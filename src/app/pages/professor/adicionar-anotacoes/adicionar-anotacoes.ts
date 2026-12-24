import {
  Component,
  effect,
  inject,
  signal,
  ViewChild,
  DestroyRef,
} from '@angular/core';

import { CommonModule } from '@angular/common';

import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subject, switchMap, map, timeout, TimeoutError, catchError, EMPTY } from 'rxjs';

import { SelecionarTurmaComponent } from './selecionar-turma/selecionar-turma.component';
import { SelecionarAlunoComponent } from './selecionar-aluno/selecionar-aluno.component';
import {
  AnotacaoFormData,
  FormAdicionarAnotacaoComponent,
} from './form-adicionar-anotacao/form-adicionar-anotacao.component';

import { AuthService } from '../../../services/auth.service';
import { roleEnum } from '../../../types/role';

import { StudentsService } from '../../../services/students/students.service';
import { NotesService } from '../../../services/notes/notes.service';
import { ClassroomsService } from '../../../services/classrooms/classrooms.service';

import { Classroom } from '../../../models/classrooms.dto';
import { SelectableAluno } from '../../../models/selectable';
import { StatusModal } from '../../../components/modal/status-modal';
import { DataFeedback } from '../../../components/data-feedback/data-feedback';
import { DATA_LOAD_TIMEOUT_MS, DataLoadState } from '../../../utils/data-load-state';
import { focusMainHeading } from '../../../utils/focus-management';

@Component({
  selector: 'app-adicionar-anotacoes',
  standalone: true,
  imports: [
    CommonModule,
    SelecionarTurmaComponent,
    SelecionarAlunoComponent,
    FormAdicionarAnotacaoComponent,
    StatusModal,
    DataFeedback,
  ],
  templateUrl: './adicionar-anotacoes.html',
})
export class AdicionarAnotacoes {
  private readonly auth = inject(AuthService);
  private readonly studentsService = inject(StudentsService);
  private readonly notesService = inject(NotesService);
  private readonly classroomsService = inject(ClassroomsService);
  private readonly destroyRef = inject(DestroyRef);

  role = this.auth.role;
  roleEnum = roleEnum;

  etapa = signal<'turma' | 'aluno' | 'form'>('turma');

  turmaSelecionada = signal<Classroom | null>(null);
  alunoSelecionado = signal<SelectableAluno | null>(null);

  /** Fonte única da verdade: o signal do service para turmas. */
  turmas = this.classroomsService.classrooms;

  /** Alunos vem do StudentsService quando responsável, ou do fluxo de seleção quando professor. */
  alunos = this.studentsService.students;

  /** Bloqueia envios duplicados enquanto a requisição está pendente. */
  readonly salvando = signal(false);

  /** Estado de carregamento das turmas (etapa 'turma'). */
  readonly estadoTurmas = signal<DataLoadState>('idle');

  /** Estado de carregamento dos alunos (etapa 'aluno'). */
  readonly estadoAlunos = signal<DataLoadState>('idle');

  @ViewChild('statusModal', { static: true })
  readonly statusModal?: StatusModal;

  @ViewChild(FormAdicionarAnotacaoComponent) private formulario?: FormAdicionarAnotacaoComponent;

  /**
   * Dispara o carregamento de alunos: seleção de turma (professor) ou
   * atualização manual (responsável). O switchMap garante que apenas a
   * última requisição fique ativa.
   */
  private readonly carregarAlunos$ = new Subject<number | 'meus'>();

  /** Recarga de turmas — cada emissão cancela a anterior. */
  private readonly atualizacaoTurmas$ = new Subject<void>();

  /**
   * Geração do fluxo de alunos: incrementada a cada emissão do
   * `carregarAlunos$` e em `voltarTurma()`. Uma resposta só é aplicada se
   * for a mais recente — impede que dados de seleção antiga avancem a etapa
   * ou sobrescrevam o estado da seleção atual.
   */
  private geracaoAlunos = 0;

  constructor() {
    this.carregarAlunos$.pipe(
      switchMap((origem) => {
        const geracao = ++this.geracaoAlunos;
        const carga$ =
          origem === 'meus'
            ? this.studentsService.myStudents()
            : this.studentsService.getByClassroom(origem);

        // Erro/timeout tratados DENTRO do switchMap: o subject permanece
        // vivo para retry e o estado é definido pelo fluxo único.
        return carga$.pipe(
          timeout(DATA_LOAD_TIMEOUT_MS),
          map(() => ({ origem, geracao })),
          catchError((err: unknown) => {
            if (geracao !== this.geracaoAlunos) return EMPTY;
            this.estadoAlunos.set(err instanceof TimeoutError ? 'timeout' : 'error');
            this.abrirModal('Erro', 'Erro ao carregar alunos.');
            return EMPTY;
          }),
        );
      }),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe({
      next: ({ origem, geracao }) => {
        // Resposta obsoleta (usuário voltou ou fez nova seleção): descarta.
        if (geracao !== this.geracaoAlunos) return;

        this.estadoAlunos.set('loaded');
        // Após carregar os alunos de uma turma selecionada, avança para a
        // etapa de seleção de aluno (fluxo professor). Para 'meus', a etapa
        // já é 'aluno' desde o início (fluxo responsável).
        if (origem !== 'meus' && this.role() === roleEnum.TEACHER) {
          this.etapa.set('aluno');
        }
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

    effect(() => {
      const role = this.role();

      if (!role) return;

      // RESPONSABLE
      if (role === roleEnum.RESPONSIBLE) {
        this.etapa.set('aluno');
        this.carregarAlunos$.next('meus');
      }

      // TEACHER → BUSCAR TURMAS
      if (role === roleEnum.TEACHER) {
        this.atualizarTurmas();
      }
    });
  }

  selecionarTurma(turma: Classroom): void {
    this.turmaSelecionada.set(turma);
    this.alunoSelecionado.set(null);
    this.estadoAlunos.set('loading');

    // switchMap: uma nova seleção cancela a requisição obsoleta anterior.
    this.carregarAlunos$.next(turma.id);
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

  selecionarAluno(aluno: SelectableAluno): void {
    this.alunoSelecionado.set(aluno);
    this.etapa.set('form');
    focusMainHeading();
  }

  voltarTurma(): void {
    if (this.role() === roleEnum.RESPONSIBLE) return;

    // Invalida a geração do fluxo de alunos: respostas pendentes de uma
    // seleção antiga não podem avançar a etapa nem aplicar estado. O
    // subscription permanece viva para novas emissões (seleções futuras).
    this.geracaoAlunos++;
    this.etapa.set('turma');
    focusMainHeading();
  }

  voltarAluno(): void {
    this.etapa.set('aluno');
    focusMainHeading();
  }

  salvarAnotacao(dados: AnotacaoFormData): void {
    const aluno = this.alunoSelecionado();
    const role = this.role();

    if (!aluno || !role || this.salvando()) return;

    this.salvando.set(true);

    const visibleToResponsible =
      role === roleEnum.TEACHER
        ? !dados.privado
        : true; // responsible sempre é true

    this.notesService.create(aluno.id,
      dados.texto,
      visibleToResponsible,
      dados.imagem).pipe(
        takeUntilDestroyed(this.destroyRef),
      ).subscribe({
        next: () => {
          this.salvando.set(false);
          this.formulario?.limpar();
          this.abrirModal('Sucesso', 'Anotação salva com sucesso');
        },
        error: () => {
          this.salvando.set(false);
          this.abrirModal('Erro', 'Erro ao salvar anotação');
        },
      });
  }

  abrirModal(titulo: string, mensagem: string): void {
    this.statusModal?.open(titulo, mensagem);
  }
}
