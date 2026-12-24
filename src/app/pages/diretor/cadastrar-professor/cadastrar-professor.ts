import {
  Component,
  OnInit,
  ViewChild,
  inject,
  DestroyRef,
  signal,
} from '@angular/core';

import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';

import { CommonModule } from '@angular/common';

import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import { catchError, of, timeout, TimeoutError } from 'rxjs';

import { ClassroomsService } from '../../../services/classrooms/classrooms.service';

import { TeacherDTO } from '../../../models/teacher.dto';
import { TeachersService } from '../../../services/teachers/teachers.service';
import { StatusModal } from '../../../components/modal/status-modal';
import { AccessibleControl } from '../../../directives/accessible-control';
import { AccessibleForm } from '../../../directives/accessible-form';
import { DataFeedback } from '../../../components/data-feedback/data-feedback';
import { DATA_LOAD_TIMEOUT_MS, DataLoadState } from '../../../utils/data-load-state';
import { focusElement } from '../../../utils/focus-management';
import { extractErrorMessage } from '../../../utils/http-error';

@Component({
  selector: 'app-cadastrar-professor',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, StatusModal, AccessibleControl, AccessibleForm, DataFeedback],
  templateUrl: './cadastrar-professor.html',
  styleUrl: './cadastrar-professor.scss',
})
export class CadastrarProfessor implements OnInit {
  private readonly fb = inject(FormBuilder);

  private readonly classroomsService = inject(ClassroomsService);

  private readonly teachersService = inject(TeachersService);

  private readonly destroyRef = inject(DestroyRef);

  @ViewChild('statusModal', { static: true })
  readonly statusModal?: StatusModal;

  /** Fonte única da verdade: o signal exposto pelo service. */
  readonly availableClassrooms = this.classroomsService.classrooms;

  /** Estado de carregamento das turmas para o DataFeedback. */
  readonly estadoTurmas = signal<DataLoadState>('idle');

  /** Bloqueia submits duplicados enquanto a requisição está pendente. */
  readonly salvando = signal(false);

  form = this.fb.nonNullable.group({
    name: ['', [Validators.required, Validators.minLength(2)]],
    lastName: ['', [Validators.required, Validators.minLength(2)]],
    email: ['', [Validators.required, Validators.email]],
    password: ['', [Validators.required, Validators.minLength(6), Validators.maxLength(255)]],
    classrooms: this.fb.array([this.createClassroom()]),
  });

  ngOnInit(): void {
    this.carregarTurmas();
  }

  /**
   * Carregamento de turmas com estado visível (DataFeedback): loading →
   * loaded/error/timeout. Método dedicado — usado pelo ngOnInit e pelo
   * retry manual, sem reexecutar o ciclo de vida do componente.
   */
  carregarTurmas(): void {
    this.estadoTurmas.set('loading');
    this.classroomsService
      .getAll()
      .pipe(
        timeout(DATA_LOAD_TIMEOUT_MS),
        catchError((err: unknown) => {
          this.estadoTurmas.set(err instanceof TimeoutError ? 'timeout' : 'error');
          this.statusModal?.open('Erro', 'Não foi possível carregar as turmas.');
          return of(null);
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: (result) => {
          if (result !== null) this.estadoTurmas.set('loaded');
        },
      });
  }

  get classrooms() {
    return this.form.controls.classrooms;
  }

  private createClassroom() {
    // A turma é selecionada pelo ID (não pelo nome), evitando busca e fallbacks.
    return this.fb.control<number | null>(null, [Validators.required]);
  }

  addClassroom(): void {
    this.classrooms.push(this.createClassroom());
    focusElement(`#teacher-class-${this.classrooms.length - 1}`);
  }

  removeClassroom(index: number): void {
    if (this.classrooms.length > 1) {
      this.classrooms.removeAt(index);
      focusElement(`#teacher-class-${Math.min(index, this.classrooms.length - 1)}`);
    }
  }

  register(): void {
    if (this.form.invalid || this.salvando()) {
      this.form.markAllAsTouched();

      return;
    }

    this.salvando.set(true);

    const formValue = this.form.getRawValue();

    // Filtro por type guard: remove `null` sem cast, mantendo `number`.
    const classroomIds = formValue.classrooms.filter(
      (id): id is number => id !== null,
    );

    const teacherDTO: TeacherDTO = {
      firstName: formValue.name,
      lastName: formValue.lastName,
      email: formValue.email,
      password: formValue.password,
      classroomIds,
    };

    this.teachersService
      .create(teacherDTO)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (response) => {
          this.salvando.set(false);
          this.statusModal?.open('Sucesso', `Professor ${response.name} cadastrado com sucesso!`);
          this.resetForm();
        },
        error: (error) => {
          this.salvando.set(false);
          this.statusModal?.open(
            'Erro',
            extractErrorMessage(error, 'Erro desconhecido ao cadastrar professor.'),
          );
        },
      });
  }

  private resetForm(): void {
    this.form.reset();
    this.classrooms.clear();
    this.classrooms.push(this.createClassroom());
  }
}
