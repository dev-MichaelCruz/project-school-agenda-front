import {
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  signal,
  ViewChild,
} from '@angular/core';

import { CommonModule } from '@angular/common';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subject, switchMap, map, timeout, TimeoutError } from 'rxjs';
import { ListToolbar } from '../../../components/list-toolbar/list-toolbar';
import { DataFeedback } from '../../../components/data-feedback/data-feedback';
import { DATA_LOAD_TIMEOUT_MS, DataLoadState } from '../../../utils/data-load-state';
import { matchesSearch } from '../../../utils/search';

import { AnotacaoCardComponent } from './anotacao-card/anotacao-card.component';
import { AnotacoesViewComponent } from './anotacoes-view/anotacoes-view.component';
import { SelecionarAlunoComponent } from '../adicionar-anotacoes/selecionar-aluno/selecionar-aluno.component';
import { SelecionarTurmaComponent } from '../adicionar-anotacoes/selecionar-turma/selecionar-turma.component';

import { AuthService } from '../../../services/auth.service';
import { roleEnum } from '../../../types/role';

import { NotesService } from '../../../services/notes/notes.service';
import { StudentsService } from '../../../services/students/students.service';
import { ClassroomsService } from '../../../services/classrooms/classrooms.service';

import { Note } from '../../../models/notes.dto';
import { Classroom } from '../../../models/classrooms.dto';
import { SelectableAluno } from '../../../models/selectable';
import { StatusModal } from '../../../components/modal/status-modal';
import { focusMainHeading } from '../../../utils/focus-management';

@Component({
  selector: 'app-visualizar-anotacoes',
  standalone: true,
  imports: [
    CommonModule,
    AnotacaoCardComponent,
    AnotacoesViewComponent,
    SelecionarAlunoComponent,
    SelecionarTurmaComponent,
    ListToolbar,
    DataFeedback,
    StatusModal,
  ],
  styleUrls: ['./visualizar-anotacoes.component.scss'],
  templateUrl: './visualizar-anotacoes.component.html',
})
export class VisualizarAnotacoesComponent {

  private readonly auth = inject(AuthService);
  private readonly notesService = inject(NotesService);
  private readonly studentsService = inject(StudentsService);
  private readonly classroomsService = inject(ClassroomsService);
  private readonly destroyRef = inject(DestroyRef);

  role = this.auth.role;
  roleEnum = roleEnum;

  etapa = signal<'turma' | 'aluno' | 'lista'>('turma');

  /** Fonte única da verdade: os signals dos services. */
  turmas = this.classroomsService.classrooms;
  alunos = this.studentsService.students;

  turmaSelecionada = signal<Classroom | null>(null);
  alunoSelecionado = signal<SelectableAluno | null>(null);

  /** Bloqueia submits duplicados de "marcar como lida" enquanto pendente. */
  readonly atualizandoLida = signal(false);

  /** Estado de carregamento das turmas (etapa 'turma'). */
  readonly estadoTurmas = signal<DataLoadState>('idle');

  /** Estado de carregamento dos alunos (etapa 'aluno'). */
  readonly estadoAlunos = signal<DataLoadState>('idle');

  /** Estado de carregamento das anotações (etapa 'lista'). */
  readonly estadoAnotacoes = signal<DataLoadState>('idle');

  busca = signal('');

  /**
   * Derivadas do signal do service (única fonte da verdade):
   * separa as anotações entre enviadas por responsáveis e por professores.
   */
  anotacoes = computed(() =>
    this.notesService.notes().filter((nota) => nota.authorRole === roleEnum.RESPONSIBLE)
  );

  anotacoesPais = computed(() =>
    this.notesService.notes().filter((nota) => nota.authorRole === roleEnum.TEACHER)
  );

  anotacoesFiltradas = computed(() => this.filtrarAnotacoes(this.anotacoes()));
  anotacoesProfessoresFiltradas = computed(() => this.filtrarAnotacoes(this.anotacoesPais()));

  private filtrarAnotacoes(anotacoes: Note[]): Note[] {
    return anotacoes.filter((nota) =>
      matchesSearch(`${nota.data} ${nota.texto} ${nota.authorName}`, this.busca())
    );
  }

  selecionadaId = signal<number | null>(null);

  @ViewChild('statusModal', { static: true })
  readonly statusModal?: StatusModal;

  /**
   * Dispara o carregamento de anotações. O switchMap cancela requisições
   * obsoletas quando o aluno muda ou a lista é recarregada rapidamente.
   */
  private readonly carregarPorAluno$ = new Subject<number>();

  /** Subject para recarga manual (toolbar), reaproveitando o fluxo por aluno. */
  private readonly recarregar$ = new Subject<void>();

  /** Subject de carregamento de alunos por turma — cancela requisições obsoletas. */
  private readonly carregarAlunos$ = new Subject<number | 'meus'>();

  /** Subject de recarga de turmas — cada emissão cancela a anterior. */
  private readonly atualizacaoTurmas$ = new Subject<void>();

  /** Evita reentrância enquanto a carga de turmas está pendente. */
  private turmasCarregando = false;

  constructor() {

    effect(() => {

      const role = this.role();

      if (!role) return;

      // RESPONSABLE
      if (role === roleEnum.RESPONSIBLE) {
        this.etapa.set('aluno');

        // Passa pelo Subject de alunos para ter tratamento de erro único.
        this.carregarAlunos$.next('meus');
      }

      // TEACHER
      if (role === roleEnum.TEACHER) {
        this.atualizarTurmas();
      }
    });

    this.carregarPorAluno$.pipe(
      switchMap((alunoId) => this.notesService.list(alunoId).pipe(timeout(DATA_LOAD_TIMEOUT_MS))),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe({
      next: () => {
        // O signal do service já foi atualizado; aqui só o estado da tela.
        this.estadoAnotacoes.set('loaded');
        this.etapa.set('lista');
        focusMainHeading();
      },
      error: (err: unknown) => {
        this.estadoAnotacoes.set(err instanceof TimeoutError ? 'timeout' : 'error');
        this.abrirModal('Erro', 'Não foi possível carregar as anotações.');
      },
    });

    // Recarga manual: dispara o fluxo por aluno atual (com navegação e
    // cancelamento de requisições obsoletas pelo switchMap).
    this.recarregar$.pipe(
      switchMap(() => {
        const aluno = this.alunoSelecionado();
        return aluno
          ? this.notesService.list(aluno.id).pipe(timeout(DATA_LOAD_TIMEOUT_MS))
          : [];
      }),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe({
      error: (err: unknown) => {
        this.estadoAnotacoes.set(err instanceof TimeoutError ? 'timeout' : 'error');
        this.abrirModal('Erro', 'Não foi possível atualizar as anotações.');
      },
    });

    // Carregamento de alunos: turma (professor) ou próprios (responsável).
    this.carregarAlunos$.pipe(
      switchMap((origem) => {
        const carga$ =
          origem === 'meus'
            ? this.studentsService.myStudents()
            : this.studentsService.getByClassroom(origem);

        // Propaga a origem junto com os alunos para o handler de next.
        return carga$.pipe(timeout(DATA_LOAD_TIMEOUT_MS), map(() => origem));
      }),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe({
      next: (origem) => {
        // O signal do service (alunos) já foi atualizado. Para professor,
        // avança para a etapa de aluno após a carga concluir.
        this.estadoAlunos.set('loaded');
        if (origem !== 'meus' && this.role() === roleEnum.TEACHER) {
          this.etapa.set('aluno');
          focusMainHeading();
        }
      },
      error: (err: unknown) => {
        this.estadoAlunos.set(err instanceof TimeoutError ? 'timeout' : 'error');
        this.abrirModal('Erro', 'Não foi possível carregar os alunos.');
      },
    });

    // Recarga de turmas: subscription única; cada emissão cancela a anterior.
    this.atualizacaoTurmas$.pipe(
      switchMap(() => this.classroomsService.myClassrooms().pipe(timeout(DATA_LOAD_TIMEOUT_MS))),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe({
      next: () => {
        this.turmasCarregando = false;
        this.estadoTurmas.set('loaded');
      },
      error: (err: unknown) => {
        this.turmasCarregando = false;
        this.estadoTurmas.set(err instanceof TimeoutError ? 'timeout' : 'error');
        this.abrirModal('Erro', 'Não foi possível atualizar as turmas.');
      },
    });
  }

  anotacaoSelecionada = computed(() => {

    const id = this.selecionadaId();

    if (!id) return null;

    return this.notesService.notes().find((item) => item.id === id) ?? null;

  });

  selecionarTurma(turma: Classroom): void {

    this.turmaSelecionada.set(turma);
    this.alunoSelecionado.set(null);
    this.busca.set('');

    // switchMap: uma nova seleção cancela a requisição obsoleta anterior.
    this.carregarAlunos$.next(turma.id);
  }

  selecionarAluno(aluno: SelectableAluno): void {
    this.busca.set('');
    this.selecionadaId.set(null);
    this.alunoSelecionado.set(aluno);
    this.estadoAnotacoes.set('loading');
    this.carregarPorAluno$.next(aluno.id);
  }

  atualizarTurmas(): void {
    // switchMap: recarregamentos rápidos cancelam a requisição anterior.
    if (this.turmasCarregando) return;
    this.turmasCarregando = true;
    this.estadoTurmas.set('loading');
    this.atualizacaoTurmas$.next();
  }

  atualizarAlunos(): void {
    const turma = this.turmaSelecionada();
    const role = this.role();

    if (role === roleEnum.RESPONSIBLE) {
      this.carregarAlunos$.next('meus');
      return;
    }

    if (!turma) return;

    this.carregarAlunos$.next(turma.id);
  }

  atualizarAnotacoes(): void {
    this.estadoAnotacoes.set('loading');
    this.recarregar$.next();
  }

  voltarAluno(): void {
    this.alunoSelecionado.set(null);
    this.selecionadaId.set(null);
    this.etapa.set('aluno');
    focusMainHeading();
  }

  voltarTurma(): void {

    if (this.role() === roleEnum.RESPONSIBLE) {
      return;
    }

    this.etapa.set('turma');
    focusMainHeading();
  }

  selecionar(id: number): void {
    this.selecionadaId.set(id);
    focusMainHeading();
  }

  fecharView(): void {
    this.selecionadaId.set(null);
    focusMainHeading();
  }

  podeMarcarComoLida(): boolean {

    const nota = this.anotacaoSelecionada();
    const role = this.role();

    if (!nota || !role) {
      return false;
    }

    // não pode marcar sua própria anotação

    if (role === nota.authorRole) {
      return false;
    }

    return true;
  }

  marcarComoLida(): void {

    const nota = this.anotacaoSelecionada();

    // Guarda contra submit duplicado enquanto a requisição está pendente.
    if (!nota || this.atualizandoLida()) return;

    this.atualizandoLida.set(true);

    this.notesService
      .setStatus(nota.raw, 'RESOLVED')
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({

        next: () => {

          this.atualizandoLida.set(false);

          // Recarrega do service — o signal compartilhado é a única fonte
          // da verdade, sem cópias locais para sincronizar.
          this.recarregarPorAlunoAtual();

          this.abrirModal(
            'Sucesso',
            'Anotação marcada como lida com sucesso!'
          );
        },

        error: () => {

          this.atualizandoLida.set(false);

          this.abrirModal(
            'Erro',
            'Não foi possível marcar a anotação como lida.'
          );
        },

      });
  }

  private recarregarPorAlunoAtual(): void {
    const aluno = this.alunoSelecionado();
    if (aluno) this.carregarPorAluno$.next(aluno.id);
  }

  abrirModal(titulo: string, mensagem: string): void {
    this.statusModal?.open(titulo, mensagem);
  }
}
