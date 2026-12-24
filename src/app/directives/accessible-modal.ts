import { Directive, ElementRef, effect, input, inject, untracked } from '@angular/core';
import { focusMainHeading, trapTabKey } from '../utils/focus-management';

@Directive({
  selector: '[appAccessibleModal]',
  standalone: true,
  host: {
    '(show.bs.modal)': 'rememberFocus()',
    '(shown.bs.modal)': 'focusInitialControl()',
    '(hide.bs.modal)': 'onHideRequested($event)',
    '(hidden.bs.modal)': 'restoreFocus()',
    '(keydown)': 'onKeydown($event)',
  },
})
export class AccessibleModal {
  /**
   * Quando true, simula a abertura do modal (memoriza e foca o primeiro
   * controle); ao virar false, devolve o foco à origem — para componentes que
   * controlam o modal via signals, sem o JavaScript do Bootstrap.
   */
  aberto = input(false);

  /**
   * Quando true, bloqueia o fechamento por ESC/backdrop (operações
   * pendentes): o `hide.bs.modal` é cancelado no capture phase antes do
   * Bootstrap processar o evento.
   */
  fecharBloqueado = input(false);

  private element = inject<ElementRef<HTMLElement>>(ElementRef);
  private opener: HTMLElement | null = null;
  private estavaAberto = false;

  constructor() {
    effect(() => {
      const visivel = this.aberto();
      const transicao = visivel !== this.estavaAberto;
      untracked(() => (this.estavaAberto = visivel));

      if (!transicao) return;

      if (visivel) {
        this.rememberFocus();
        this.focusInitialControl();
      } else {
        this.releaseFocus();
        this.restoreFocus();
      }
    });
  }

  onKeydown(event: KeyboardEvent): void {
    trapTabKey(event, this.element.nativeElement);
  }

  /**
   * Intercepta o pedido de fechamento (ESC/backdrop/btn-close). Com
   * `fecharBloqueado` ativo, cancela o evento e devolve o foco ao modal:
   * a operação pendente não pode ter seu modal descartado no meio do
   * caminho.
   */
  onHideRequested(event: Event): void {
    if (this.fecharBloqueado()) {
      event.preventDefault();
      event.stopPropagation();
      const control =
        this.element.nativeElement.querySelector<HTMLElement>(
          '.modal-footer button:not([disabled]), .modal-header .btn-close:not([disabled])',
        ) ?? this.element.nativeElement;
      control.focus();
      return;
    }
    this.releaseFocus();
  }

  rememberFocus(): void {
    this.opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  }

  focusInitialControl(): void {
    const modal = this.element.nativeElement;
    (modal.querySelector<HTMLElement>('[data-modal-initial-focus]')
      ?? modal.querySelector<HTMLElement>('.modal-footer .btn-secondary')
      ?? modal.querySelector<HTMLElement>('.modal-footer button')
      ?? modal.querySelector<HTMLElement>('.btn-close'))?.focus();
  }

  releaseFocus(): void {
    if (this.element.nativeElement.contains(document.activeElement)) {
      this.opener?.focus();
      if (this.element.nativeElement.contains(document.activeElement)) {
        (document.activeElement as HTMLElement)?.blur();
      }
    }
  }

  restoreFocus(): void {
    if (document.querySelector('.modal.show')) return;
    if (this.opener?.isConnected && this.opener.getClientRects().length && !this.opener.closest('[inert]')) {
      this.opener.focus();
    } else {
      focusMainHeading();
    }
  }
}