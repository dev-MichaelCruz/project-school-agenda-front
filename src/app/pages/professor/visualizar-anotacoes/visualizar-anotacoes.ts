import {
  Component,
  computed,
  effect,
  inject,
  signal,
  ViewChild,
  ElementRef,
  AfterViewInit,
} from '@angular/core';

import { CommonModule } from '@angular/common';
import { ListToolbar } from '../../../components/list-toolbar/list-toolbar';
import { matchesSearch } from '../../../utils/search';

import { AnotacaoCardComponent } from './anotacao-card/anotacao-card.component';
import { AnotacoesViewComponent } from './anotacoes-view/anotacoes-view.component';
import { SelecionarAlunoComponent } from '../adicionar-anotacoes/selecionar-aluno/selecionar-aluno.component';
import { SelecionarTurmaComponent } from '../adicionar-anotacoes/selecionar-turma/selecionar-turma.component';

import { AuthService } from '../../../services/auth-service';
import { roleEnum } from '../../../types/role';

import { NotesService } from '../../../services/notes/notes.service';
import { StudentsService } from '../../../services/students/students.service';
import { ClassroomsService } from '../../../services/classrooms/classrooms.service';

import { Note } from '../../../models/notes.dto';
import { Student } from '../../../models/students.dto';
import { Classroom } from '../../../models/classrooms.dto';
import { SelectableAluno } from '../../../models/selectable';
import { AccessibleModal } from '../../../directives/accessible-modal';
import { focusMainHeading } from '../../../utils/focus-management';

declare var bootstrap: any;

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
    AccessibleModal,
  ],
  styleUrls: ['./visualizar-anotacoes.component.scss'],
  templateUrl: './visualizar-anotacoes.component.html',
})
export class VisualizarAnotacoesComponent implements AfterViewInit {

  private auth = inject(AuthService);
  private notesService = inject(NotesService);
  private studentsService = inject(StudentsService);
  private classroomsService = inject(ClassroomsService);

  role = this.auth.role;
  roleEnum = roleEnum;

  etapa = signal<'turma' | 'aluno' | 'lista'>('turma');

  turmas = signal<Classroom[]>([]);
  alunos = signal<SelectableAluno[]>([]);

  turmaSelecionada = signal<Classroom | null>(null);
  alunoSelecionado = signal<SelectableAluno | null>(null);

  anotacoes = signal<Note[]>([]);
  anotacoesPais = signal<Note[]>([]);
  busca = signal('');
  private atualizacao = signal(0);

  anotacoesFiltradas = computed(() => this.filtrarAnotacoes(this.anotacoes()));
  anotacoesProfessoresFiltradas = computed(() => this.filtrarAnotacoes(this.anotacoesPais()));

  private filtrarAnotacoes(anotacoes: Note[]): Note[] {
    return anotacoes.filter((nota) =>
      matchesSearch(`${nota.data} ${nota.texto} ${nota.authorName}`, this.busca())
    );
  }

  selecionadaId = signal<number | null>(null);

  @ViewChild('statusModal') modalRef!: ElementRef;

  private modalInstance: any;

  modalTitulo = signal('');
  modalMensagem = signal('');

  ngAfterViewInit(): void {

    if (typeof bootstrap !== 'undefined' && this.modalRef?.nativeElement) {
      this.modalInstance = new bootstrap.Modal(
        this.modalRef.nativeElement
      );
    }
  }

  abrirModal(titulo: string, mensagem: string): void {

    this.modalTitulo.set(titulo);
    this.modalMensagem.set(mensagem);

    this.modalInstance?.show();
  }

  fecharModal(): void {
    this.modalInstance?.hide();
  }

  constructor() {

    effect(() => {

      const role = this.role();

      if (!role) return;

      // RESPONSIBLE

      if (role === roleEnum.RESPONSIBLE) {

        this.etapa.set('aluno');

        this.studentsService
          .myStudentsAsResponsible()
          .subscribe({

            next: (res) => this.alunos.set(res),

            error: () => this.alunos.set([]),

          });
      }

      // TEACHER

      if (role === roleEnum.TEACHER) {

        this.classroomsService
          .myClassrooms()
          .subscribe({

            next: (res) => this.turmas.set(res),

            error: (err) => {

              console.error(err);

              this.turmas.set([]);
            },

          });
      }
    });

    effect(() => {

      const aluno = this.alunoSelecionado();
      const role = this.role();

      if (!aluno || !role) return;

      this.atualizacao();

      this.notesService
        .list(aluno.id)
        .subscribe({

          next: (notas) => {

            // PROFESSOR

            if (role === roleEnum.TEACHER) {

              // enviadas pelos responsáveis

              this.anotacoes.set(
                notas.filter(
                  (n) => n.authorRole === roleEnum.RESPONSIBLE
                )
              );

              // enviadas pelos professores

              this.anotacoesPais.set(
                notas.filter(
                  (n) => n.authorRole === roleEnum.TEACHER
                )
              );

            } else {

              // enviadas pelos responsáveis

              this.anotacoes.set(
                notas.filter(
                  (n) => n.authorRole === roleEnum.RESPONSIBLE
                )
              );

              // enviadas pelos professores

              this.anotacoesPais.set(
                notas.filter(
                  (n) => n.authorRole === roleEnum.TEACHER
                )
              );
            }

            this.etapa.set('lista');
            focusMainHeading();
          },

          error: () => this.abrirModal('Erro', 'Não foi possível carregar as anotações.'),

        });
    });
  }

  anotacaoSelecionada = computed(() => {

    const id = this.selecionadaId();

    if (!id) return null;

    return [
      ...this.anotacoes(),
      ...this.anotacoesPais(),
    ].find((item) => item.id === id) ?? null;

  });

  selecionarTurma(turma: Classroom): void {

    this.turmaSelecionada.set(turma);

    this.classroomsService
      .getStudentsByClassroom(turma.id)
      .subscribe({

        next: (res) => {

          this.alunos.set(res);

          this.etapa.set('aluno');
          focusMainHeading();
        },

        error: (err) => {

          console.error(err);

          this.alunos.set([]);
        },

      });
  }

  selecionarAluno(aluno: SelectableAluno): void {
    this.busca.set('');
    this.selecionadaId.set(null);
    this.alunoSelecionado.set(aluno);
  }

  atualizarTurmas(): void {
    this.classroomsService.myClassrooms().subscribe({
      next: (turmas) => this.turmas.set(turmas),
      error: () => this.abrirModal('Erro', 'Não foi possível atualizar as turmas.'),
    });
  }

  atualizarAlunos(): void {
    const turma = this.turmaSelecionada();
    const request = this.role() === roleEnum.RESPONSIBLE
      ? this.studentsService.myStudentsAsResponsible()
      : turma ? this.classroomsService.getStudentsByClassroom(turma.id) : null;

    request?.subscribe({
      next: (alunos) => this.alunos.set(alunos),
      error: () => this.abrirModal('Erro', 'Não foi possível atualizar os alunos.'),
    });
  }

  atualizarAnotacoes(): void {
    this.atualizacao.update((value) => value + 1);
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

    if (!nota) return;

    this.notesService
      .setStatus(nota.raw, 'RESOLVED')
      .subscribe({

        next: () => {

          this.anotacoes.update((lista) =>
            lista.map((item) =>
              item.id === nota.id
                ? { ...item, lida: true }
                : item
            )
          );

          this.anotacoesPais.update((lista) =>
            lista.map((item) =>
              item.id === nota.id
                ? { ...item, lida: true }
                : item
            )
          );

          this.abrirModal(
            'Sucesso',
            'Anotação marcada como lida com sucesso!'
          );
        },

        error: (err) => {

          console.error(err);

          this.abrirModal(
            'Erro',
            'Não foi possível marcar a anotação como lida.'
          );
        },

      });
  }
}
