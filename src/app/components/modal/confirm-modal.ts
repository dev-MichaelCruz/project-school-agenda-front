import {
  AfterViewInit,
  Component,
  DestroyRef,
  ElementRef,
  OnDestroy,
  ViewChild,
  inject,
  input,
  output,
  signal,
} from '@angular/core';

import { CommonModule } from '@angular/common';

import { AccessibleModal } from '../../directives/accessible-modal';
import {
  BootstrapModalLike,
  beginModalClosing,
  createBootstrapModal,
  dispatchModalDisposed,
  modalLifecycleEvents,
  scheduleWhenModalsReady,
} from '../../utils/bootstrap-modal';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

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
      [fecharBloqueado]="pending()"
    >
      <div class="modal-dialog modal-dialog-centered">
        <div class="modal-content">
          <div class="modal-header">
            <h2 [id]="titleId" class="modal-title fs-5">{{ title() }}</h2>
            <button
              type="button"
              class="btn-close"
              [attr.aria-label]="pending() ? 'Fechamento bloqueado durante exclusão' : 'Fechar confirmação'"
              [disabled]="pending()"
              data-bs-dismiss="modal"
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
            <button
              type="button"
              class="btn btn-secondary"
              [disabled]="pending()"
              data-bs-dismiss="modal"
            >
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

  /** Cancelamento de abertura agendada (se o componente for destruído). */
  private cancelScheduledOpen?: () => void;

  private readonly destroyRef = inject(DestroyRef);

  /** Controla visibilidade para consumers via signal. */
  readonly visivel = signal(false);

  ngAfterViewInit(): void {
    const element = this.modalElement.nativeElement;
    this.modalInstance = createBootstrapModal(element);

    // Coordenação por fases do serial de fechamento:
    // - `hide.bs.modal` → inicia o fechamento (beginModalClosing marca o
    //   serial como pendente ANTES da animação terminar);
    // - `hidden.bs.modal` → sincroniza a visibilidade; a liberação da fila
    //   é feita pelo serial no mesmo evento hidden deste elemento.
    // Listeners por elemento: o ciclo de outro modal nunca interfere.
    modalLifecycleEvents(element)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((phase) => {
        if (phase === 'hide') {
          beginModalClosing(element);
          return;
        }
        this.visivel.set(false);
      });
  }

  /** Abre o modal de confirmação, respeitando a fila de fechamento. */
  open(): void {
    // Bloqueia reabertura durante operação pendente: a resposta da
    // operação anterior nunca deve redesenhar/reabrir este modal.
    if (this.pending()) return;

    // Cancela agendamento anterior pendente (evita show duplicado).
    this.cancelScheduledOpen?.();

    // Execução síncrona (nenhum modal em fechamento): o callback dispara
    // IMEDIATAMENTE e o scheduleWhenModalsReady retorna no-op. Nesse caso
    // NÃO guardamos cancelamento — assim o close() posterior chama hide()
    // de fato em vez de "cancelar" um no-op e deixar o modal visível.
    let sincrono = false;
    this.cancelScheduledOpen = scheduleWhenModalsReady(() => {
      // Abertura agendada já disparou: não há mais nada a cancelar.
      this.cancelScheduledOpen = undefined;
      this.visivel.set(true);
      this.modalInstance?.show();
      sincrono = true;
    });
    if (sincrono) {
      this.cancelScheduledOpen = undefined;
    }
  }

  /**
   * Fecha o modal de confirmação. Se houver abertura agendada (open()
   * chamado antes de show() disparar), cancela o agendamento em vez de
   * chamar hide() em um modal que nunca abriu.
   *
   * O bloqueio de fechamento é EXCLUSIVO do caminho do usuário (ESC,
   * backdrop, botão X e "Cancelar") — implementado pela diretiva
   * `appAccessibleModal` via `fecharBloqueado`, que cancela o
   * `hide.bs.modal` no capture phase. `close()` é o fechamento
   * programático autorizado após sucesso: ele NÃO pode ser bloqueado pelo
   * input `pending`, pois o pai chama `excluindo.set(false)` e `close()`
   * no mesmo tick síncrono — o novo valor do input ainda não propagou, e
   * bloquear aqui impediria o fechamento (bug de produção).
   */
  close(): void {
    if (this.cancelScheduledOpen) {
      this.cancelScheduledOpen();
      this.cancelScheduledOpen = undefined;
      return;
    }

    this.modalInstance?.hide();
  }

  ngOnDestroy(): void {
    // Cancela abertura agendada se ainda não disparou.
    this.cancelScheduledOpen?.();

    // Dispose da instância: remove backdrop e classes do body deste modal
    // sem afetar outros modais que possam estar abertos.
    this.modalInstance?.dispose();
    dispatchModalDisposed(this.modalElement.nativeElement);
  }
}