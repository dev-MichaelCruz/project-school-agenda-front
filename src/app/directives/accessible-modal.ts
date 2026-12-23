import { Directive, ElementRef, effect, input, inject, untracked } from '@angular/core';
import { focusMainHeading, trapTabKey } from '../utils/focus-management';

@Directive({
  selector: '[appAccessibleModal]',
  standalone: true,
  host: {
    '(show.bs.modal)': 'rememberFocus()',
    '(shown.bs.modal)': 'focusInitialControl()',
    '(hide.bs.modal)': 'releaseFocus()',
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