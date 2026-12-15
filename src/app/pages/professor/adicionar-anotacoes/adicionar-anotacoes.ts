import {
  Component,
  effect,
  inject,
  signal,
  ElementRef,
  ViewChild,
  AfterViewInit,
} from '@angular/core';

import { CommonModule } from '@angular/common';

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
  private auth = inject(AuthService);
  private studentsService = inject(StudentsService);
  private notesService = inject(NotesService);
  private classroomsService = inject(ClassroomsService);

  role = this.auth.role;
  roleEnum = roleEnum;

  etapa = signal<'turma' | 'aluno' | 'form'>('turma');

  turmaSelecionada = signal<Classroom | null>(null);
  alunoSelecionado = signal<SelectableAluno | null>(null);

  turmas = signal<Classroom[]>([]);
  alunos = signal<SelectableAluno[]>([]);

  modalMensagem = signal('');

  @ViewChild('modalRef') modalElement!: ElementRef;
  @ViewChild(FormAdicionarAnotacaoComponent) private formulario?: FormAdicionarAnotacaoComponent;
  private modalInstance: any;

  ngAfterViewInit() {
    if (typeof bootstrap !== 'undefined' && this.modalElement?.nativeElement) {
      this.modalInstance = new bootstrap.Modal(this.modalElement.nativeElement);
    }
  }

  constructor() {
    effect(() => {
      const role = this.role();

      if (!role) return;

      // RESPONSIBLE
      if (role === roleEnum.RESPONSIBLE) {
        this.etapa.set('aluno');

        this.studentsService.myStudentsAsResponsible().subscribe({
          next: (res) => this.alunos.set(res),
          error: () => this.alunos.set([]),
        });
      }

      // TEACHER → BUSCAR TURMAS
      if (role === roleEnum.TEACHER) {
        this.classroomsService.myClassrooms().subscribe({
          next: (res) => this.turmas.set(res),
          error: (err) => {
            console.error(err);
            this.turmas.set([]);
          },
        });
      }
    });
  }

  selecionarTurma(turma: Classroom): void {
    this.turmaSelecionada.set(turma);
    this.alunoSelecionado.set(null);
    this.alunos.set([]);

    this.classroomsService.getStudentsByClassroom(turma.id).subscribe({
      next: (alunos) => {
        this.alunos.set(alunos);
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
    this.classroomsService.myClassrooms().subscribe({
      next: (turmas) => this.turmas.set(turmas),
      error: () => this.abrirModal('Não foi possível atualizar as turmas.'),
    });
  }

  atualizarAlunos(): void {
    const turma = this.turmaSelecionada();
    const request = this.role() === roleEnum.RESPONSIBLE
      ? this.studentsService.myStudentsAsResponsible()
      : turma ? this.classroomsService.getStudentsByClassroom(turma.id) : null;

    request?.subscribe({
      next: (alunos) => this.alunos.set(alunos),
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
      dados.imagem).subscribe({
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
