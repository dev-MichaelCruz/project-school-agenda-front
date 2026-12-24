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
import { Subject, switchMap } from 'rxjs';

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

  @ViewChild('statusModal', { static: true })
  readonly statusModal?: StatusModal;

  @ViewChild(FormAdicionarAnotacaoComponent) private formulario?: FormAdicionarAnotacaoComponent;

  /**
   * Dispara o carregamento de alunos: seleção de turma (professor) ou
   * atualização manual (responsável). O switchMap garante que apenas a
   * última requisição fique ativa — respostas obsoletas são descartadas.
   */
  private readonly carregarAlunos$ = new Subject<number | 'meus'>();

  constructor() {
    this.carregarAlunos$.pipe(
      switchMap((origem) =>
        origem === 'meus'
          ? this.studentsService.myStudents()
          : this.studentsService.getByClassroom(origem),
      ),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe({ error: () => this.abrirModal('Erro', 'Erro ao carregar alunos.') });

    // switchMap: recarregamentos rápidos cancelam a requisição anterior.
    this.atualizacaoTurmas$.pipe(
      switchMap(() => this.classroomsService.myClassrooms()),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe({
      error: () => this.abrirModal('Erro', 'Não foi possível atualizar as turmas.'),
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

    // switchMap: uma nova seleção cancela a requisição obsoleta anterior.
    this.carregarAlunos$.next(turma.id);
  }

  /** Subject de recarga de turmas — cada nova emissão cancela a anterior. */
  private readonly atualizacaoTurmas$ = new Subject<void>();

  atualizarTurmas(): void {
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

  selecionarAluno(aluno: SelectableAluno): void {
    this.alunoSelecionado.set(aluno);
    this.etapa.set('form');
    focusMainHeading();
  }

  voltarTurma(): void {
    if (this.role() === roleEnum.RESPONSIBLE) return;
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
