import { Component, inject, ViewChild, ElementRef, AfterViewInit, OnInit, DestroyRef, signal } from '@angular/core';

import { CommonModule } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';

import { FormArray, FormBuilder, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';

import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import { FamilyService } from '../../../services/family/family.service';

import { ChildDTO, FamilyDTO } from '../../../models/family.dto';

import { ClassroomsService } from '../../../services/classrooms/classrooms.service';

import { AccessibleControl } from '../../../directives/accessible-control';
import { AccessibleForm } from '../../../directives/accessible-form';
import { AccessibleModal } from '../../../directives/accessible-modal';
import { focusElement } from '../../../utils/focus-management';
import {
  BootstrapModalLike,
  createBootstrapModal,
} from '../../../utils/bootstrap-modal';

interface CadastrarFamiliaFormValue {
  name: string | null;
  lastName: string | null;
  email: string | null;
  password: string | null;
  children: CriancasFormValue[] | null;
}

type CriancasFormValue = Record<string, unknown>;

@Component({
  selector: 'app-cadastrar-familia',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, AccessibleControl, AccessibleForm, AccessibleModal],
  templateUrl: './cadastrar-familia.html',
  styleUrl: './cadastrar-familia.scss',
})
export class CadastrarFamilia implements AfterViewInit, OnInit {
  private readonly fb = inject(FormBuilder);

  private readonly familyService = inject(FamilyService);

  private readonly classroomsService = inject(ClassroomsService);

  private readonly destroyRef = inject(DestroyRef);

  @ViewChild('statusModal')
  readonly modalElement!: ElementRef<HTMLElement>;

  private modalInstance: BootstrapModalLike | null = null;

  modalTitle = signal('');

  modalMessage = signal('');

  /** Fonte única da verdade: o signal exposto pelo service. */
  readonly classrooms = this.classroomsService.classrooms;

  form = this.fb.group({
    name: ['', [Validators.required, Validators.minLength(2)]],

    lastName: ['', [Validators.required, Validators.minLength(2)]],

    email: ['', [Validators.required, Validators.email]],

    password: ['', [Validators.required, Validators.minLength(6), Validators.maxLength(255)]],

    children: this.fb.array([this.createChild()]),
  });

  ngOnInit(): void {
    this.classroomsService.getAll().pipe(
      takeUntilDestroyed(this.destroyRef),
    ).subscribe({
      error: () => {
        this.openModal('Erro', 'Não foi possível carregar as turmas.');
      },
    });
  }

  ngAfterViewInit(): void {
    this.modalInstance = createBootstrapModal(this.modalElement?.nativeElement ?? null);
  }

  get children(): FormArray {
    return this.form.get('children') as FormArray;
  }

  private createChild(): FormGroup {
    return this.fb.group({
      name: ['', [Validators.required]],

      gender: ['', [Validators.required]],

      birthDate: ['', [Validators.required]],

      classroom: ['', [Validators.required]],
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

  openModal(title: string, message: string): void {
    this.modalTitle.set(title);
    this.modalMessage.set(message);
    this.modalInstance?.show();
  }

  closeModal(): void {
    this.modalInstance?.hide();
  }

  register(): void {
    if (this.form.invalid || this.children.length === 0) {
      this.form.markAllAsTouched();

      return;
    }

    const familyDTO = this.buildFamilyDTO(this.form.getRawValue());

    this.familyService.create(familyDTO).subscribe({
      next: (response) => {
        this.openModal('Sucesso', `Família ${response.name} cadastrada com sucesso!`);

        this.resetForm();
      },

      error: (error) => {
        this.openModal('Erro', this.extractErrorMessage(error, 'Erro desconhecido ao cadastrar família.'));
      },
    });
  }

  private buildFamilyDTO(formValue: CadastrarFamiliaFormValue): FamilyDTO {
    return {
      firstName: formValue.name ?? '',
      lastName: formValue.lastName ?? '',
      email: formValue.email ?? '',
      password: formValue.password ?? '',
      children: (formValue.children ?? []).map((child) => this.buildChildDTO(child)),
    };
  }

  private buildChildDTO(child: CriancasFormValue): ChildDTO {
    return {
      name: child['name'] as string ?? '',
      gender: child['gender'] === 'M' ? 'MALE' : 'FEMALE',
      birthDate: child['birthDate'] as string ?? '',
      classroomId: this.resolveClassroomId(child['classroom'] as string | null),
    };
  }

  private resolveClassroomId(classroomName: string | null): number {
    return this.classrooms().find((classroom) => classroom.name === classroomName)?.id ?? 0;
  }

  private extractErrorMessage(error: unknown, fallback: string): string {
    const body = (error as HttpErrorResponse | null)?.error as unknown;
    if (typeof body === 'string') return body;
    if (typeof body === 'object' && body !== null) {
      const record = body as Record<string, unknown>;
      if (typeof record['message'] === 'string') return record['message'];
      if (typeof record['error'] === 'string') return record['error'];
      if (Array.isArray(record['errors'])) return record['errors'].join(', ');
    }
    return fallback;
  }

  private resetForm(): void {
    this.form.reset();

    this.children.clear();

    this.children.push(this.createChild());
  }
}
