import {
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  signal,
  ViewChild,
  ElementRef,
  AfterViewInit,
} from '@angular/core';

import { CommonModule } from '@angular/common';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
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
import { NoteDTO } from '../../../models/notes.dto';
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

  @ViewChild('statusModal') private modalElement?: ElementRef<HTMLElement>;

  private modalInstance: BootstrapModalLike | null = null;

  modalTitulo = signal('');
  modalMensagem = signal('');

  ngAfterViewInit(): void {
    this.modalInstance = createBootstrapModal(this.modalElement?.nativeElement ?? null);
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

      // RESPONSABLE
      if (role === roleEnum.RESPONSIBLE) {
        this.etapa.set('aluno');

        this.studentsService
          .myStudents()
          .pipe(takeUntilDestroyed(this.destroyRef))
          .subscribe({ error: () => {} });
      }

      // TEACHER
      if (role === roleEnum.TEACHER) {
        this.classroomsService
          .myClassrooms()
          .pipe(takeUntilDestroyed(this.destroyRef))
          .subscribe({ error: (err) => console.error(err) });
      }
    });

    effect(() => {

      const aluno = this.alunoSelecionado();
      if (!aluno) return;

      // O contador de atualização força uma recarga manual sob demanda.
      this.atualizacao();

      this.notesService
        .list(aluno.id)
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe({
          next: (notas) => this.classificarAnotacoes(notas),
          error: () => this.abrirModal('Erro', 'Não foi possível carregar as anotações.'),
        });
    });
  }

  /** Separa as anotações entre as enviadas por responsáveis e por professores. */
  private classificarAnotacoes(notas: Note[]): void {
    this.anotacoes.set(notas.filter((nota) => nota.authorRole === roleEnum.RESPONSIBLE));
    this.anotacoesPais.set(notas.filter((nota) => nota.authorRole === roleEnum.TEACHER));

    this.etapa.set('lista');
    focusMainHeading();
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
    this.alunoSelecionado.set(null);
    this.busca.set('');

    this.classroomsService
      .getClassroomsByStudent(turma.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          // O signal do service (alunos) já foi atualizado; aqui só navega.
          this.etapa.set('aluno');
          focusMainHeading();
        },
        error: (err) => console.error(err),
      });
  }

  selecionarAluno(aluno: SelectableAluno): void {
    this.busca.set('');
    this.selecionadaId.set(null);
    this.alunoSelecionado.set(aluno);
  }

  atualizarTurmas(): void {
    this.classroomsService
      .myClassrooms()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        error: () => this.abrirModal('Erro', 'Não foi possível atualizar as turmas.'),
      });
  }

  atualizarAlunos(): void {
    const turma = this.turmaSelecionada();
    const request = this.role() === roleEnum.RESPONSIBLE
      ? this.studentsService.myStudents()
      : turma ? this.classroomsService.getClassroomsByStudent(turma.id) : null;

    request?.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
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
      .pipe(takeUntilDestroyed(this.destroyRef))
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
