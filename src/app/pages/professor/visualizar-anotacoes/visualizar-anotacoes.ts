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
import { EMPTY, Subject, switchMap, map, timeout, TimeoutError, catchError } from 'rxjs';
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
   * Fluxo único de carregamento de anotações: seleção de aluno e recarga
   * manual (toolbar / pós-"marcar como lida") passam pelo mesmo Subject.
   * O switchMap cancela a requisição anterior quando o aluno muda.
   */
  private readonly carregarAnotacoes$ = new Subject<number>();

  /** Carregamento de alunos: turma (professor) ou próprios (responsável). */
  private readonly carregarAlunos$ = new Subject<number | 'meus'>();

  /** Recarga de turmas — cada emissão cancela a anterior. */
  private readonly atualizacaoTurmas$ = new Subject<void>();

  /**
   * Sinaliza a navegação para a etapa 'lista' apenas quando o carregamento
   * de anotações parte da seleção de um aluno. Recargas manuais (mesmo
   * aluno) atualizam a lista sem re-navegar nem roubar o foco.
   */
  private navegarParaLista = false;

  /**
   * Geração do fluxo de alunos: incrementada a cada emissão do
   * `carregarAlunos$` e em `voltarTurma()`. Uma resposta só é aplicada se
   * a geração não mudou desde a emissão — impede que dados de uma seleção
   * antiga avancem a etapa ou sobrescrevam o estado da seleção atual.
   */
  private geracaoAlunos = 0;

  constructor() {

    effect(() => {

      const role = this.role();

      if (!role) return;

      // RESPONSABLE
      if (role === roleEnum.RESPONSIBLE) {
        this.etapa.set('aluno');
        this.estadoAlunos.set('loading');

        // Passa pelo Subject de alunos para ter tratamento de erro único.
        this.carregarAlunos$.next('meus');
      }

      // TEACHER
      if (role === roleEnum.TEACHER) {
        this.atualizarTurmas();
      }
    });

    // Fluxo único de anotações. Erro/timeout são tratados DENTRO do
    // switchMap: o estado é atualizado e o subject permanece vivo para
    // novas emissões (retry após 500/timeout funciona normalmente).
    this.carregarAnotacoes$.pipe(
      switchMap((alunoId) => {
        const navegando = this.navegarParaLista;
        this.navegarParaLista = false;
        return this.notesService.list(alunoId).pipe(
          timeout(DATA_LOAD_TIMEOUT_MS),
          catchError((err: unknown) => {
            this.estadoAnotacoes.set(err instanceof TimeoutError ? 'timeout' : 'error');
            this.abrirModal(
              'Erro',
              navegando
                ? 'Não foi possível carregar as anotações.'
                : 'Não foi possível atualizar as anotações.',
            );
            return EMPTY;
          }),
        );
      }),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe({
      next: () => {
        // O signal do service já foi atualizado; aqui só o estado da tela.
        this.estadoAnotacoes.set('loaded');
        if (this.etapa() !== 'lista') {
          this.etapa.set('lista');
          focusMainHeading();
        }
      },
    });

    // Carregamento de alunos. Erro/timeout tratados DENTRO do switchMap
    // (o subject permanece vivo para retry). A geração é incrementada a
    // cada emissão e em `voltarTurma()`: uma resposta só é aplicada se for
    // a mais recente — dados de seleção antiga nunca avançam a etapa nem
    // sobrescrevem o estado da seleção atual.
    this.carregarAlunos$.pipe(
      switchMap((origem) => {
        const geracao = ++this.geracaoAlunos;
        const carga$ =
          origem === 'meus'
            ? this.studentsService.myStudents()
            : this.studentsService.getByClassroom(origem);

        return carga$.pipe(
          timeout(DATA_LOAD_TIMEOUT_MS),
          map(() => ({ origem, geracao })),
          catchError((err: unknown) => {
            if (geracao !== this.geracaoAlunos) return EMPTY;
            this.estadoAlunos.set(err instanceof TimeoutError ? 'timeout' : 'error');
            this.abrirModal('Erro', 'Não foi possível carregar os alunos.');
            return EMPTY;
          }),
        );
      }),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe({
      next: ({ origem, geracao }) => {
        // Resposta obsoleta (usuário voltou ou fez nova seleção): descarta.
        if (geracao !== this.geracaoAlunos) return;

        // Responsável: a etapa já é 'aluno'; basta o estado.
        if (origem === 'meus') {
          this.estadoAlunos.set('loaded');
          return;
        }

        // Professor: avança para a etapa de aluno e foca o título.
        this.estadoAlunos.set('loaded');
        this.etapa.set('aluno');
        focusMainHeading();
      },
    });

    // Recarga de turmas. Erro/timeout tratados dentro do switchMap.
    this.atualizacaoTurmas$.pipe(
      switchMap(() =>
        this.classroomsService.myClassrooms().pipe(
          timeout(DATA_LOAD_TIMEOUT_MS),
          catchError((err: unknown) => {
            this.estadoTurmas.set(err instanceof TimeoutError ? 'timeout' : 'error');
            this.abrirModal('Erro', 'Não foi possível atualizar as turmas.');
            return EMPTY;
          }),
        ),
      ),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe({
      next: () => {
        this.estadoTurmas.set('loaded');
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
    // Seleção simula a navegação para a etapa 'lista' ao concluir.
    this.navegarParaLista = true;
    this.carregarAnotacoes$.next(aluno.id);
  }

  atualizarTurmas(): void {
    // switchMap: recarregamentos rápidos cancelam a requisição anterior.
    this.estadoTurmas.set('loading');
    this.atualizacaoTurmas$.next();
  }

  atualizarAlunos(): void {
    const turma = this.turmaSelecionada();
    const role = this.role();

    if (role === roleEnum.RESPONSIBLE) {
      this.estadoAlunos.set('loading');
      this.carregarAlunos$.next('meus');
      return;
    }

    if (!turma) return;

    this.estadoAlunos.set('loading');
    this.carregarAlunos$.next(turma.id);
  }

  atualizarAnotacoes(): void {
    const aluno = this.alunoSelecionado();
    if (!aluno) return;

    // Recarga manual: mesmo fluxo da seleção, mas sem re-navegar. O estado
    // 'loading' é definido dentro do switchMap — o fluxo completo
    // (loading → loaded) é garantido pelo subscribe único.
    this.estadoAnotacoes.set('loading');
    this.carregarAnotacoes$.next(aluno.id);
  }

  voltarAluno(): void {
    // Invalida qualquer carregamento de anotações pendente do aluno
    // abandonado, impedindo avanço posterior de etapa.
    this.alunoSelecionado.set(null);
    this.selecionadaId.set(null);
    this.navegarParaLista = false;
    this.etapa.set('aluno');
    focusMainHeading();
  }

  voltarTurma(): void {

    if (this.role() === roleEnum.RESPONSIBLE) {
      return;
    }

    // Invalida a geração do fluxo de alunos: respostas pendentes de uma
    // seleção antiga não podem avançar a etapa nem aplicar estado.
    this.geracaoAlunos++;
    this.navegarParaLista = false;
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

    // Valida permissões (autor/role) e protege contra submit duplicado
    // enquanto a requisição está pendente.
    if (!nota || !this.podeMarcarComoLida() || this.atualizandoLida()) return;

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
    if (aluno) this.carregarAnotacoes$.next(aluno.id);
  }

  abrirModal(titulo: string, mensagem: string): void {
    this.statusModal?.open(titulo, mensagem);
  }
}
