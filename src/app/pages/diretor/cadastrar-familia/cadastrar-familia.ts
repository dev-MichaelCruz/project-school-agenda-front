import { Component, inject, ViewChild, OnInit, DestroyRef, signal } from '@angular/core';

import { CommonModule } from '@angular/common';

import {
  FormBuilder,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';

import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import { catchError, of, timeout, TimeoutError } from 'rxjs';

import { FamilyService } from '../../../services/family/family.service';
import { ChildDTO, FamilyDTO } from '../../../models/family.dto';
import { ClassroomsService } from '../../../services/classrooms/classrooms.service';

import { StatusModal } from '../../../components/modal/status-modal';
import { AccessibleControl } from '../../../directives/accessible-control';
import { AccessibleForm } from '../../../directives/accessible-form';
import { DataFeedback } from '../../../components/data-feedback/data-feedback';
import { DATA_LOAD_TIMEOUT_MS, DataLoadState } from '../../../utils/data-load-state';
import { focusElement } from '../../../utils/focus-management';
import { extractErrorMessage } from '../../../utils/http-error';

/** Valor de um grupo de criança no formulário (turma selecionada por ID). */
interface ChildFormValue {
  name: string;
  gender: string;
  birthDate: string;
  classroomId: number | null;
}

@Component({
  selector: 'app-cadastrar-familia',
  standalone: true,
  imports: [
    CommonModule,
    ReactiveFormsModule,
    StatusModal,
    AccessibleControl,
    AccessibleForm,
    DataFeedback,
  ],
  templateUrl: './cadastrar-familia.html',
  styleUrl: './cadastrar-familia.scss',
})
export class CadastrarFamilia implements OnInit {
  private readonly fb = inject(FormBuilder);
  private readonly familyService = inject(FamilyService);
  private readonly classroomsService = inject(ClassroomsService);
  private readonly destroyRef = inject(DestroyRef);

  @ViewChild('statusModal', { static: true })
  readonly statusModal?: StatusModal;

  /** Fonte única da verdade: o signal exposto pelo service. */
  readonly classrooms = this.classroomsService.classrooms;

  /** Estado de carregamento das turmas para o DataFeedback. */
  readonly estadoTurmas = signal<DataLoadState>('idle');

  /** Bloqueia submits duplicados enquanto a requisição está pendente. */
  readonly salvando = signal(false);

  form = this.fb.nonNullable.group({
    name: ['', [Validators.required, Validators.minLength(2)]],
    lastName: ['', [Validators.required, Validators.minLength(2)]],
    email: ['', [Validators.required, Validators.email]],
    password: ['', [Validators.required, Validators.minLength(6), Validators.maxLength(255)]],
    children: this.fb.array([this.createChild()], [Validators.minLength(1)]),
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

  get children() {
    return this.form.controls.children;
  }

  private createChild() {
    // Grupo tipado explicitamente: `classroomId` é `number | null` sem cast.
    // O tipo do grupo é derivado dos controles (padrão do FormBuilder),
    // garantindo que `getRawValue()` já produza `number | null`.
    return this.fb.group({
      name: this.fb.nonNullable.control('', [Validators.required]),
      gender: this.fb.nonNullable.control('', [Validators.required]),
      birthDate: this.fb.nonNullable.control('', [Validators.required]),
      // A turma é selecionada pelo ID (não pelo nome), evitando fallbacks.
      classroomId: this.fb.control<number | null>(null, [Validators.required]),
    });
  }

  addChild(): void {
    this.children.push(this.createChild());
    focusElement(`#child_name_${this.children.length - 1}`);
  }

  removeChild(index: number): void {
    if (this.children.length > 1) {
      this.children.removeAt(index);
      focusElement(`#child_name_${Math.min(index, this.children.length - 1)}`);
    }
  }

  register(): void {
    if (this.form.invalid || this.salvando()) {
      this.form.markAllAsTouched();
      return;
    }

    this.salvando.set(true);

    const formValue = this.form.getRawValue();

    this.familyService
      .create(
        this.buildFamilyDTO({
          ...formValue,
          // O formulário válido garante que não há `null`; o filtro é
          // verificação de tipos, não um cast.
          children: formValue.children.filter(
            (child): child is Omit<ChildFormValue, 'classroomId'> & { classroomId: number } =>
              child.classroomId !== null,
          ),
        }),
      )
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (response) => {
          this.salvando.set(false);
          this.statusModal?.open('Sucesso', `Família ${response.name} cadastrada com sucesso!`);
          this.resetForm();
        },
        error: (error) => {
          this.salvando.set(false);
          this.statusModal?.open(
            'Erro',
            extractErrorMessage(error, 'Erro desconhecido ao cadastrar família.'),
          );
        },
      });
  }

  /**
   * Converte o valor do formulário no DTO enviado à API.
   * `register()` só chama este método com o formulário válido, então
   * `classroomId` é sempre um número — sem cast nem fallback.
   */
  private buildFamilyDTO(formValue: {
    name: string;
    lastName: string;
    email: string;
    password: string;
    children: (Omit<ChildFormValue, 'classroomId'> & { classroomId: number })[];
  }): FamilyDTO {
    return {
      firstName: formValue.name,
      lastName: formValue.lastName,
      email: formValue.email,
      password: formValue.password,
      children: formValue.children.map((child) => ({
        name: child.name,
        gender: child.gender === 'M' ? 'MALE' : 'FEMALE',
        birthDate: child.birthDate,
        // O ID já vem do select; sem busca por nome e sem fallback 0.
        classroomId: child.classroomId,
      })) satisfies ChildDTO[],
    };
  }

  private resetForm(): void {
    this.form.reset();
    this.children.clear();
    this.children.push(this.createChild());
  }
}