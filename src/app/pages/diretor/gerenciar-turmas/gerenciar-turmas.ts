import { CommonModule } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';

import { Component, DestroyRef, inject, OnInit, signal, ViewChild, ElementRef } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { timeout, TimeoutError } from 'rxjs';
import { DataFeedback } from '../../../components/data-feedback/data-feedback';
import { DATA_LOAD_TIMEOUT_MS, DataLoadState } from '../../../utils/data-load-state';

import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';

import { Classroom } from '../../../models/classrooms.dto';

import { ClassroomsService } from '../../../services/classrooms/classrooms.service';
import { AccessibleControl } from '../../../directives/accessible-control';
import { AccessibleForm } from '../../../directives/accessible-form';
import { AccessibleModal } from '../../../directives/accessible-modal';
import {
  BootstrapModalLike,
  createBootstrapModal,
} from '../../../utils/bootstrap-modal';

@Component({
  selector: 'app-gerenciar-turmas',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, DataFeedback, AccessibleControl, AccessibleForm, AccessibleModal],
  templateUrl: './gerenciar-turmas.html',
  styleUrl: './gerenciar-turmas.scss',
})
export class GerenciarTurmas implements OnInit {
  private readonly fb = inject(FormBuilder);

  private readonly classroomsService = inject(ClassroomsService);
  private readonly destroyRef = inject(DestroyRef);

  estadoDados = signal<DataLoadState>('idle');

  /** Fonte única da verdade: o signal exposto pelo service. */
  turmas = this.classroomsService.classrooms;

  submitted = signal(false);

  turmaSelecionada = signal<Classroom | null>(null);

  modalMensagem = signal('');

  @ViewChild('modalExcluirTurma')
  private modalExcluirElement!: ElementRef<HTMLElement>;

  @ViewChild('modalMensagemTurma')
  private modalMensagemElement!: ElementRef<HTMLElement>;

  private modalExcluirInstance: BootstrapModalLike | null = null;
  private modalMensagemInstance: BootstrapModalLike | null = null;

  form = this.fb.group({
    turma: ['', Validators.required],
  });

  ngOnInit(): void {
    this.carregarTurmas();
  }

  carregarTurmas(): void {
    if (this.estadoDados() === 'loading') return;

    this.estadoDados.set('loading');

    this.classroomsService.getAll().pipe(
      timeout(DATA_LOAD_TIMEOUT_MS),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe({
      next: () => {
        // O signal do service já foi atualizado pelo tap; aqui só o estado da tela.
        this.estadoDados.set('loaded');
      },

      error: (err: unknown) => {
        this.estadoDados.set(err instanceof TimeoutError ? 'timeout' : 'error');
      },
    });
  }

  cadastrar(): void {
    this.submitted.set(true);

    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    const nome = this.form.getRawValue().turma?.trim();

    if (!nome) return;

    this.classroomsService.create(nome).subscribe({
      next: () => {
        this.carregarTurmas();

        this.form.reset();

        this.submitted.set(false);

        this.abrirModalMensagem('Turma cadastrada com sucesso.');
      },

      error: (error: unknown) => {
        this.abrirModalMensagem(extractErrorMessage(error, 'Erro ao cadastrar turma.'));
      },
    });
  }

  abrirModalExcluir(turma: Classroom): void {
    this.turmaSelecionada.set(turma);

    if (!this.modalExcluirElement?.nativeElement) return;

    this.modalExcluirInstance ??= createBootstrapModal(this.modalExcluirElement.nativeElement);

    this.modalExcluirInstance?.show();
  }

  confirmarExclusao(): void {
    const turma = this.turmaSelecionada();

    if (!turma) return;

    this.classroomsService.remove(turma.id).subscribe({
      next: () => {
        // O signal do service já sincroniza a lista localmente via tap.

        this.fecharModalExcluir();

        this.abrirModalMensagem('Turma deletada com sucesso.');
      },

      error: (error: unknown) => {
        this.fecharModalExcluir();

        this.abrirModalMensagem(extractErrorMessage(error, 'Erro ao deletar turma.'));
      },
    });
  }

  fecharModalExcluir(): void {
    if (this.modalExcluirInstance) {
      this.modalExcluirInstance.hide();
    }
  }

  abrirModalMensagem(mensagem: string): void {
    this.modalMensagem.set(mensagem);

    if (!this.modalMensagemElement?.nativeElement) return;

    this.modalMensagemInstance ??= createBootstrapModal(this.modalMensagemElement.nativeElement);

    this.modalMensagemInstance?.show();
  }
}

function extractErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof HttpErrorResponse && typeof error.error === 'string') {
    return error.error;
  }
  return fallback;
}
