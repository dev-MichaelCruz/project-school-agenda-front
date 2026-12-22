import {
  Component,
  effect,
  inject,
  signal,
  ElementRef,
  ViewChild,
  AfterViewInit,
  DestroyRef,
} from '@angular/core';

import { CommonModule } from '@angular/common';

import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import { SelecionarTurmaComponent } from './selecionar-turma/selecionar-turma.component';
import { SelecionarAlunoComponent } from './selecionar-aluno/selecionar-aluno.component';
import { FormAdicionarAnotacaoComponent } from './form-adicionar-anotacao/form-adicionar-anotacao.component';

import { AuthService } from '../../../services/auth-service';
import { roleEnum } from '../../../types/role';

import { StudentsService } from '../../../services/students/students.service';
import { NotesService } from '../../../services/notes/notes.service';
import { ClassroomsService } from '../../../services/classrooms/classrooms.service';

import { Student } from '../../../models/students.dto';
import { Classroom } from '../../../models/classrooms.dto';
import { SelectableAluno } from '../../../models/selectable';
import { AccessibleModal } from '../../../directives/accessible-modal';
import { focusMainHeading } from '../../../utils/focus-management';

declare var bootstrap: any;

interface BootstrapModalLike {
  show(): void;
  hide(): void;
}

/** Cria a instância do modal Bootstrap, se o script estiver carregado. */
function createBootstrapModal(element: HTMLElement | null): BootstrapModalLike | null {
  return typeof bootstrap !== 'undefined' && element ? new bootstrap.Modal(element) : null;
}

@Component({
  selector: 'app-adicionar-anotacoes',
  standalone: true,
  imports: [
    CommonModule,
    SelecionarTurmaComponent,
    SelecionarAlunoComponent,
    FormAdicionarAnotacaoComponent,
    AccessibleModal,
  ],
  templateUrl: './adicionar-anotacoes.html',
})
export class AdicionarAnotacoes implements AfterViewInit {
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

  modalMensagem = signal('');

  @ViewChild('modalRef') private modalElement?: ElementRef<HTMLElement>;
  @ViewChild(FormAdicionarAnotacaoComponent) private formulario?: FormAdicionarAnotacaoComponent;
  private modalInstance: BootstrapModalLike | null = null;

  ngAfterViewInit(): void {
    this.modalInstance = createBootstrapModal(this.modalElement?.nativeElement ?? null);
  }

  constructor() {
    effect(() => {
      const role = this.role();

      if (!role) return;

      // RESPONSABLE
      if (role === roleEnum.RESPONSIBLE) {
        this.etapa.set('aluno');

        this.studentsService.myStudents().pipe(
          takeUntilDestroyed(this.destroyRef),
        ).subscribe({
          error: () => {},
        });
      }

      // TEACHER → BUSCAR TURMAS
      if (role === roleEnum.TEACHER) {
        this.classroomsService.myClassrooms().pipe(
          takeUntilDestroyed(this.destroyRef),
        ).subscribe({
          error: (err) => {
            console.error(err);
          },
        });
      }
    });
  }

  selecionarTurma(turma: Classroom): void {
    this.turmaSelecionada.set(turma);
    this.alunoSelecionado.set(null);

    this.classroomsService.getClassroomsByStudent(turma.id).pipe(
      takeUntilDestroyed(this.destroyRef),
    ).subscribe({
      next: () => {
        // O signal do service (alunos) já foi atualizado; aqui só navega.
        this.etapa.set('aluno');
        focusMainHeading();
      },
      error: (err) => {
        console.error(err);
        this.abrirModal('Erro ao carregar alunos da turma');
      },
    });
  }

  atualizarTurmas(): void {
    this.classroomsService.myClassrooms().pipe(
      takeUntilDestroyed(this.destroyRef),
    ).subscribe({
      error: () => this.abrirModal('Não foi possível atualizar as turmas.'),
    });
  }

  atualizarAlunos(): void {
    const turma = this.turmaSelecionada();
    const request = this.role() === roleEnum.RESPONSIBLE
      ? this.studentsService.myStudents()
      : turma ? this.classroomsService.getClassroomsByStudent(turma.id) : null;

    request?.pipe(
      takeUntilDestroyed(this.destroyRef),
    ).subscribe({
      error: () => this.abrirModal('Não foi possível atualizar os alunos.'),
    });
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

  salvarAnotacao(dados: any): void {
    const aluno = this.alunoSelecionado();
    const role = this.role();

    if (!aluno || !role) return;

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
          this.formulario?.limpar();
          this.abrirModal('Anotação salva com sucesso');

          // this.etapa.set(role === roleEnum.RESPONSIBLE ? 'aluno' : 'turma');
        },
        error: (err) => {
          console.error(err);
          this.abrirModal('Erro ao salvar anotação');
        },
      });
  }

  abrirModal(mensagem: string): void {
    this.modalMensagem.set(mensagem);
    this.modalInstance?.show();
  }

  fecharModal(): void {
    this.modalInstance?.hide();
  }
}
