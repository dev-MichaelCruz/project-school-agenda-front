import {
  AfterViewInit,
  Component,
  ElementRef,
  OnDestroy,
  ViewChild,
  signal,
} from '@angular/core';

import { CommonModule } from '@angular/common';

import { AccessibleModal } from '../../directives/accessible-modal';
import { BootstrapModalLike, createBootstrapModal } from '../../utils/bootstrap-modal';

let nextId = 1;

/**
 * Modal compartilhado de aviso (sucesso/erro/informativo).
 *
 * Substitui as ~6 cópias de markup Bootstrap + lógica openModal/closeModal
 * que existiam em cadastrar-familia, cadastrar-professor, gerenciar-turmas,
 * visualizar-anotacoes e adicionar-anotacoes. Mantém acessibilidade e foco
 * via `appAccessibleModal` e faz cleanup do backdrop na destruição.
 *
 * Uso:
 * ```html
 * <app-status-modal #modal />
 * ```
 * ```typescript
 * @ViewChild('modal') modal?: StatusModal;
 * this.modal?.open('Sucesso', 'Operação concluída.');
 * ```
 */
@Component({
  selector: 'app-status-modal',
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
      aria-describedby="statusModalDescription"
    >
      <div class="modal-dialog modal-dialog-centered">
        <div class="modal-content">
          <div class="modal-header">
            <h2 [id]="titleId" class="modal-title fs-5">{{ title() }}</h2>
            <button
              type="button"
              class="btn-close"
              aria-label="Fechar aviso"
              (click)="close()"
            ></button>
          </div>
          <div class="modal-body" id="statusModalDescription">
            <p class="mb-0">{{ message() }}</p>
          </div>
          <div class="modal-footer">
            <button type="button" class="btn btn-primary" (click)="close()">OK</button>
          </div>
        </div>
      </div>
    </div>
  `,
})
export class StatusModal implements AfterViewInit, OnDestroy {
  /** Id único por instância, evita colisão de aria-labelledby. */
  readonly titleId = `status-modal-title-${nextId++}`;

  readonly title = signal('Aviso');
  readonly message = signal('');

  @ViewChild('modalElement', { static: true })
  private modalElement!: ElementRef<HTMLElement>;

  private modalInstance: BootstrapModalLike | null = null;

  ngAfterViewInit(): void {
    this.modalInstance = createBootstrapModal(this.modalElement.nativeElement);
  }

  /** Abre o modal com título e mensagem. */
  open(title: string, message: string): void {
    this.title.set(title);
    this.message.set(message);
    this.modalInstance?.show();
  }

  /** Fecha o modal programaticamente. */
  close(): void {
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