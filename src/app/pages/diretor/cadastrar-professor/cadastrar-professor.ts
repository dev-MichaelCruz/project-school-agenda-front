import { AfterViewInit, Component, ElementRef, OnInit, ViewChild, inject, DestroyRef, signal } from '@angular/core';

import { FormArray, FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';

import { CommonModule } from '@angular/common';

import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import { ClassroomsService } from '../../../services/classrooms/classrooms.service';

import { Classroom } from '../../../models/classrooms.dto';


import { TeacherDTO } from '../../../models/teacher.dto';
import { TeachersService } from '../../../services/teachers/teachers.service';
import { AccessibleControl } from '../../../directives/accessible-control';
import { AccessibleForm } from '../../../directives/accessible-form';
import { AccessibleModal } from '../../../directives/accessible-modal';
import { focusElement } from '../../../utils/focus-management';

declare var bootstrap: any;

@Component({
  selector: 'app-cadastrar-professor',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, AccessibleControl, AccessibleForm, AccessibleModal],
  templateUrl: './cadastrar-professor.html',
  styleUrl: './cadastrar-professor.scss',
})
export class CadastrarProfessor implements OnInit, AfterViewInit {
  private readonly fb = inject(FormBuilder);

  private readonly classroomsService = inject(ClassroomsService);

  private readonly teachersService = inject(TeachersService);

  private readonly destroyRef = inject(DestroyRef);

  @ViewChild('statusModal')
  readonly modalElement!: ElementRef<HTMLElement>;

  private modalInstance: any;

  readonly modalTitle = signal('');

  readonly modalMessage = signal('');

  /** Fonte única da verdade: o signal exposto pelo service. */
  readonly availableClassrooms = this.classroomsService.classrooms;

  form = this.fb.group({
    name: ['', [Validators.required, Validators.minLength(2)]],

    lastName: ['', [Validators.required, Validators.minLength(2)]],

    email: ['', [Validators.required, Validators.email]],

    password: ['', [Validators.required, Validators.minLength(6), Validators.maxLength(255)]],

    classrooms: this.fb.array([this.fb.control('', Validators.required)]),
  });

  ngOnInit(): void {
    this.classroomsService.getAll().pipe(
      takeUntilDestroyed(this.destroyRef),
    ).subscribe({
      error: (err) => {
        console.error(err);

        this.openModal('Erro', 'Não foi possível carregar as turmas.');
      },
    });
  }

  ngAfterViewInit(): void {
    if (typeof bootstrap !== 'undefined' && this.modalElement?.nativeElement) {
      this.modalInstance = new bootstrap.Modal(this.modalElement.nativeElement);
    }
  }

  get classrooms(): FormArray {
    return this.form.get('classrooms') as FormArray;
  }

  addClassroom(): void {
    this.classrooms.push(this.fb.control('', Validators.required));
    focusElement(`#teacher-class-${this.classrooms.length - 1}`);
  }

  removeClassroom(index: number): void {
    if (this.classrooms.length > 1) {
      this.classrooms.removeAt(index);
      focusElement(`#teacher-class-${Math.min(index, this.classrooms.length - 1)}`);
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
    if (this.form.invalid) {
      this.form.markAllAsTouched();

      return;
    }

    const formValue = this.form.getRawValue();

    const classroomIds = (formValue.classrooms ?? [])
      .map((classroomName) => {
        return this.availableClassrooms().find((classroom) => classroom.name === classroomName)?.id;
      })
      .filter((id): id is number => !!id);

    const teacherDTO: TeacherDTO = {
      firstName: formValue.name ?? '',

      lastName: formValue.lastName ?? '',

      email: formValue.email ?? '',

      password: formValue.password ?? '',

      classroomIds,
    };

    this.teachersService.create(teacherDTO).subscribe({
      next: (response) => {
        this.openModal('Sucesso', `Professor ${response.name} cadastrado com sucesso!`);

        this.form.reset();

        this.classrooms.clear();

        this.classrooms.push(this.fb.control('', Validators.required));
      },

      error: (error) => {
        console.error(error);

        let message = 'Erro desconhecido ao cadastrar professor.';

        if (typeof error?.error === 'string') {
          message = error.error;
        } else if (error?.error?.message) {
          message = error.error.message;
        } else if (error?.error?.error) {
          message = error.error.error;
        } else if (Array.isArray(error?.error?.errors)) {
          message = error.error.errors.join(', ');
        }

        this.openModal('Erro', message);
      },
    });
  }
}
