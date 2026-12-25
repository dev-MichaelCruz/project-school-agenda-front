import {
  AfterViewInit,
  Component,
  DestroyRef,
  ElementRef,
  OnDestroy,
  ViewChild,
  inject,
  signal,
} from '@angular/core';

import { CommonModule } from '@angular/common';

import { AccessibleModal } from '../../directives/accessible-modal';
import {
  BootstrapModalLike,
  beginModalClosing,
  consumeAuthorizedClose,
  createBootstrapModal,
  dispatchModalDisposed,
  hasAuthorizedClose,
  markAuthorizedClose,
  modalLifecycleEvents,
  scheduleWhenModalsReady,
} from '../../utils/bootstrap-modal';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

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
      [attr.aria-describedby]="descriptionId"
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
          <div class="modal-body" [id]="descriptionId">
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
  readonly descriptionId = `status-modal-desc-${nextId++}`;

  readonly title = signal('Aviso');
  readonly message = signal('');

  /** Visibilidade sincronizada com eventos do Bootstrap (ESC/backdrop). */
  readonly visivel = signal(false);

  @ViewChild('modalElement', { static: true })
  private modalElement!: ElementRef<HTMLElement>;

  private modalInstance: BootstrapModalLike | null = null;

  /** Cancelamento de abertura agendada (se o componente for destruído). */
  private cancelScheduledOpen?: () => void;

  private readonly destroyRef = inject(DestroyRef);

  ngAfterViewInit(): void {
    const element = this.modalElement.nativeElement;
    this.modalInstance = createBootstrapModal(element);

    // Coordenação por fases do serial de fechamento:
    // - `hide.bs.modal` → inicia o fechamento (beginModalClosing marca o
    //   serial como pendente ANTES da animação terminar). Todo fechamento
    //   efetivamente não cancelado entra na coordenação, inclusive o
    //   programático: a autorização apenas permite que o evento ULTRAPASSE
    //   o bloqueio — não dispensa a coordenação do ciclo de vida.
    // - `hidden.bs.modal` → sincroniza a visibilidade; a liberação da fila
    //   é feita pelo serial no mesmo evento hidden deste elemento.
    // A marca de autorização é consumida aqui para não interferir em hides
    // posteriores — consumir não interrompe a coordenação em andamento.
    // Listeners por elemento: o ciclo de outro modal nunca interfere.
    modalLifecycleEvents(element)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((phase) => {
        if (phase === 'hide') {
          consumeAuthorizedClose(element);
          beginModalClosing(element);
          return;
        }
        this.visivel.set(false);
      });
  }

  /** Abre o modal com título e mensagem, respeitando a fila de fechamento. */
  open(title: string, message: string): void {
    this.title.set(title);
    this.message.set(message);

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
   * Fecha o modal programaticamente. Se houver abertura agendada (open()
   * chamado antes de show() disparar), cancela o agendamento em vez de
   * chamar hide() em um modal que nunca abriu.
   *
   * O fechamento programático é marcado como AUTORIZADO no elemento: a
   * marca permite que o `hide.bs.modal` resultante ultrapasse o bloqueio
   * de pendência propagado pela diretiva, mas o fechamento AINDA passa
   * pela coordenação do ciclo de vida (beginModalClosing).
   */
  close(): void {
    if (this.cancelScheduledOpen) {
      this.cancelScheduledOpen();
      this.cancelScheduledOpen = undefined;
      return;
    }

    const element = this.modalElement.nativeElement;
    markAuthorizedClose(element);
    this.modalInstance?.hide();

    // Rede de segurança: se o hide() não produziu o evento
    // hide.bs.modal, a marca não seria consumida pelo listener e
    // permaneceria ativa — abriria caminho para um fechamento não
    // autorizado futuro.
    if (hasAuthorizedClose(element)) {
      consumeAuthorizedClose(element);
    }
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