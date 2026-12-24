import { Directive, ElementRef, effect, input, inject, untracked } from '@angular/core';
import { hasAuthorizedClose } from '../utils/bootstrap-modal';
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
   *
   * Exceção: fechamento AUTORIZADO (marcado no elemento pelo
   * `close()` programático após sucesso HTTP). O input `fecharBloqueado`
   * ainda reflete o valor antigo quando o pai chama `excluindo.set(false)`
   * e `close()` no mesmo tick — bloquear esse fechamento impediria o modal
   * de fechar após a exclusão bem-sucedida. A marca é apenas CONSULTADA
   * aqui (a consuming é feita pelo componente, no mesmo evento) e o
   * bloqueio NÃO se aplica.
   */
  onHideRequested(event: Event): void {
    if (this.fecharBloqueado() && !hasAuthorizedClose(this.element.nativeElement)) {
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