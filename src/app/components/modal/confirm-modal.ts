import {
  AfterViewInit,
  Component,
  ElementRef,
  OnDestroy,
  ViewChild,
  input,
  output,
  signal,
} from '@angular/core';

import { CommonModule } from '@angular/common';

import { AccessibleModal } from '../../directives/accessible-modal';
import { BootstrapModalLike, createBootstrapModal } from '../../utils/bootstrap-modal';

let nextId = 1;

/**
 * Modal compartilhado de confirmação de exclusão.
 *
 * Centraliza o markup "Confirmar exclusão" usado por deletar-familia,
 * deletar-professor e gerenciar-turmas, com:
 * - foco inicial e restauração via `appAccessibleModal`;
 * - mensagem de erro inline (`erro`);
 * - bloqueio do botão de confirmar enquanto `pending` (sem submits duplicados).
 *
 * O conteúdo dinâmico (nome do registro) entra por projeção (`ng-content`).
 *
 * Uso:
 * ```html
 * <app-confirm-modal #modal
 *   [pending]="excluindo()"
 *   [erro]="erroExclusao()"
 *   (confirmed)="confirmarDelete()">
 *   Deseja deletar <strong>{{ selecionada()?.name }}</strong>?
 * </app-confirm-modal>
 * ```
 */
@Component({
  selector: 'app-confirm-modal',
  standalone: true,
  imports: [CommonModule, AccessibleModal],
  template: `
    <div
      #modalElement
      appAccessibleModal
      class="modal fade"
      tabindex="-1"
      aria-hidden="true"
      [attr.aria-labelledby]="titleId"
      [attr.aria-describedby]="descriptionId"
    >
      <div class="modal-dialog modal-dialog-centered">
        <div class="modal-content">
          <div class="modal-header">
            <h2 [id]="titleId" class="modal-title fs-5">{{ title() }}</h2>
            <button
              type="button"
              class="btn-close"
              data-bs-dismiss="modal"
              aria-label="Fechar confirmação"
            ></button>
          </div>

          <div [id]="descriptionId" class="modal-body">
            <ng-content />
            @if (erro()) {
              <p class="alert alert-danger mt-3 mb-0" role="alert" aria-atomic="true">
                {{ erro() }}
              </p>
            }
          </div>

          <div class="modal-footer">
            <button type="button" class="btn btn-secondary" data-bs-dismiss="modal">
              Cancelar
            </button>
            <button
              type="button"
              class="btn btn-danger"
              [disabled]="pending()"
              [attr.aria-busy]="pending() ? 'true' : null"
              (click)="confirmed.emit()"
            >
              {{ confirmLabel() }}
            </button>
          </div>
        </div>
      </div>
    </div>
  `,
})
export class ConfirmModal implements AfterViewInit, OnDestroy {
  /** Ids únicos por instância, evitam colisão de aria. */
  readonly titleId = `confirm-modal-title-${nextId++}`;
  readonly descriptionId = `confirm-modal-desc-${nextId++}`;

  readonly title = input('Confirmar exclusão');
  readonly confirmLabel = input('Excluir');

  /** Mensagem de erro inline exibida no corpo do modal. */
  readonly erro = input('');

  /** Bloqueia o botão de confirmação enquanto há requisição pendente. */
  readonly pending = input(false);

  /** Emitido quando o usuário confirma a ação. */
  readonly confirmed = output<void>();

  @ViewChild('modalElement', { static: true })
  private modalElement!: ElementRef<HTMLElement>;

  private modalInstance: BootstrapModalLike | null = null;

  /** Controla visibilidade para consumers via signal. */
  readonly visivel = signal(false);

  ngAfterViewInit(): void {
    this.modalInstance = createBootstrapModal(this.modalElement.nativeElement);
  }

  /** Abre o modal de confirmação. */
  open(): void {
    this.visivel.set(true);
    this.modalInstance?.show();
  }

  /** Fecha o modal de confirmação. */
  close(): void {
    this.visivel.set(false);
    this.modalInstance?.hide();
  }

  ngOnDestroy(): void {
    // Cleanup: remove resquícios do Bootstrap caso o modal esteja aberto.
    document.body.classList.remove('modal-open');
    document
      .querySelectorAll<HTMLElement>('.modal-backdrop')
      .forEach((backdrop) => backdrop.remove());
  }
}