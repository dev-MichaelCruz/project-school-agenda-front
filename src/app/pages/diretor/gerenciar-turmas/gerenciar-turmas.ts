import { CommonModule } from '@angular/common';

import { Component, DestroyRef, inject, OnInit, signal, ViewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { timeout, TimeoutError } from 'rxjs';
import { DataFeedback } from '../../../components/data-feedback/data-feedback';
import { DATA_LOAD_TIMEOUT_MS, DataLoadState } from '../../../utils/data-load-state';

import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';

import { Classroom } from '../../../models/classrooms.dto';

import { ClassroomsService } from '../../../services/classrooms/classrooms.service';
import { ConfirmModal } from '../../../components/modal/confirm-modal';
import { StatusModal } from '../../../components/modal/status-modal';
import { AccessibleControl } from '../../../directives/accessible-control';
import { AccessibleForm } from '../../../directives/accessible-form';
import { extractErrorMessage } from '../../../utils/http-error';

@Component({
  selector: 'app-gerenciar-turmas',
  standalone: true,
  imports: [
    CommonModule,
    ReactiveFormsModule,
    DataFeedback,
    ConfirmModal,
    StatusModal,
    AccessibleControl,
    AccessibleForm,
  ],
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

  /** Bloqueia cadastros/exclusões duplicados enquanto há requisição pendente. */
  readonly salvando = signal(false);

  readonly excluindo = signal(false);

  turmaSelecionada = signal<Classroom | null>(null);

  /** Mensagem de erro exibida no modal de confirmação de exclusão. */
  erroExclusao = signal('');

  @ViewChild('confirmModal', { static: true })
  readonly confirmModal?: ConfirmModal;

  @ViewChild('statusModal', { static: true })
  readonly statusModal?: StatusModal;

  form = this.fb.nonNullable.group({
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

    if (this.form.invalid || this.salvando()) {
      this.form.markAllAsTouched();
      return;
    }

    const nome = this.form.controls.turma.value.trim();

    if (!nome) return;

    this.salvando.set(true);

    this.classroomsService
      .create(nome)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.salvando.set(false);

          this.carregarTurmas();

          this.form.reset();

          this.abrirModalMensagem('Sucesso', 'Turma cadastrada com sucesso.');
        },

        error: (error: unknown) => {
          this.salvando.set(false);
          this.abrirModalMensagem('Erro', extractErrorMessage(error, 'Erro ao cadastrar turma.'));
        },
      });
  }

  abrirModalExcluir(turma: Classroom): void {
    // Bloqueia abrir uma nova confirmação enquanto uma exclusão/cadastro
    // está pendente: evita que a resposta da operação de A atue no modal
    // ou no estado de uma operação B.
    if (this.excluindo() || this.salvando()) return;

    this.erroExclusao.set('');
    this.turmaSelecionada.set(turma);
    this.confirmModal?.open();
  }

  confirmarExclusao(): void {
    const turma = this.turmaSelecionada();

    if (!turma || this.excluindo()) return;

    this.excluindo.set(true);

    this.classroomsService
      .remove(turma.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.excluindo.set(false);

          // O signal do service já sincroniza a lista localmente via tap.
          this.confirmModal?.close();

          this.abrirModalMensagem('Sucesso', 'Turma deletada com sucesso.');
        },

        error: (error: unknown) => {
          this.excluindo.set(false);
          this.erroExclusao.set(
            extractErrorMessage(error, 'Erro ao deletar turma.'),
          );
        },
      });
  }

  private abrirModalMensagem(titulo: string, mensagem: string): void {
    this.statusModal?.open(titulo, mensagem);
  }
}
