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
  ModalPhase,
  beginModalClosing,
  consumeAuthorizedClose,
  createBootstrapModal,
  disposeModalSafely,
  holdModalQueue,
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

  /**
   * Fase real do ciclo de vida do Bootstrap para este modal. Coordena a
   * destruição segura (`disposeModalSafely`): a instância só é descartada
   * quando a transição em andamento termina (nenhum callback assíncrono
   * acessa uma instância destruída).
   */
  private modalPhase: ModalPhase = 'hidden';

  /** Cancelamento de abertura agendada (se o componente for destruído). */
  private cancelScheduledOpen?: () => void;

  /** Marca a destruição do componente: bloqueia open() posteriores. */
  private destroyed = false;

  /**
   * Fechamento autorizado solicitado DURANTE a abertura: o Bootstrap ignora
   * hide() enquanto a transição de abertura está em andamento — o hide é
   * adiado para o `shown.bs.modal` (coordenado pelo lifecycle).
   */
  private pendingCloseDuringOpening = false;

  /**
   * Bloqueio temporário da fila global durante o fechamento ADIADO: entre o
   * close() em fase 'opening' e a execução do hide() autorizado (no
   * shown.bs.modal), o modal ainda está visível — sem o bloqueio, outro
   * modal abriria antes do fechamento efetivo do primeiro. A retenção é
   * liberada logo após o requestAuthorizedClose() (que assume a coordenação
   * via beginModalClosing no hide.bs.modal) e em caso de destruição — o
   * fechamento adiado não pode mais ser executado.
   */
  private releaseDeferredClose?: () => void;

  private readonly destroyRef = inject(DestroyRef);

  ngAfterViewInit(): void {
    const element = this.modalElement.nativeElement;
    this.modalInstance = createBootstrapModal(element);

    // Coordenação por fases do ciclo de vida (fases reais do Bootstrap):
    // - `show`/`shown` → transições de abertura (a fase intermediária só
    //   existe quando o evento não foi cancelado);
    // - `hide` → inicia o fechamento (beginModalClosing marca o serial
    //   como pendente ANTES da animação terminar). Todo fechamento
    //   efetivamente não cancelado entra na coordenação, inclusive o
    //   programático: a autorização apenas permite que o evento ULTRAPASSE
    //   o bloqueio — não dispensa a coordenação do ciclo de vida.
    // - `hidden` → sincroniza a visibilidade; a liberação da fila é feita
    //   pelo serial no mesmo evento hidden deste elemento.
    // - `disposed` → finalização segura da instância (destruição do
    //   componente coordenada com o ciclo de vida).
    // A marca de autorização é consumida no hide para não interferir em
    // hides posteriores. Listeners por elemento: o ciclo de outro modal
    // nunca interfere.
    modalLifecycleEvents(element)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((phase) => {
        switch (phase) {
          case 'show':
            this.modalPhase = 'opening';
            break;

          case 'shown':
            this.modalPhase = 'shown';

            // Fechamento autorizado adiado durante a abertura: o hide só é
            // aceito após a transição de abertura concluir.
            if (this.pendingCloseDuringOpening) {
              this.pendingCloseDuringOpening = false;
              try {
                this.requestAuthorizedClose();
              } finally {
                // Liberar o bloqueio temporário SOMENTE após o hide ter sido
                // solicitado: a partir daqui a coordenação é do serial de
                // fechamento (beginModalClosing no hide.bs.modal). A liberação
                // é garantida mesmo em caso de exceção.
                this.releaseDeferredClose?.();
                this.releaseDeferredClose = undefined;
              }
            }
            break;

          case 'hide':
            this.modalPhase = 'closing';

            consumeAuthorizedClose(element);
            beginModalClosing(element);
            break;

          case 'hidden':
            this.modalPhase = 'hidden';
            this.visivel.set(false);
            break;

          case 'disposed':
            this.modalPhase = 'hidden';
            this.visivel.set(false);
            break;
        }
      });
  }

  /** Abre o modal com título e mensagem, respeitando a fila de fechamento. */
  open(title: string, message: string): void {
    // Componente destruído: nenhuma operação posterior pode abrir o modal.
    if (this.destroyed) return;

    // Abertura em andamento/concluída: show() duplicado seria ignorado pelo
    // Bootstrap — ignora.
    if (this.modalPhase === 'opening' || this.modalPhase === 'shown') return;

    this.title.set(title);
    this.message.set(message);

    // Cancela agendamento anterior pendente (evita show duplicado).
    this.cancelScheduledOpen?.();
    this.pendingCloseDuringOpening = false;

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
    if (this.destroyed) return;

    if (this.cancelScheduledOpen) {
      this.cancelScheduledOpen();
      this.cancelScheduledOpen = undefined;
      return;
    }

    // Abertura em andamento: o Bootstrap IGNORA hide() enquanto a
    // transição de abertura não termina — o fechamento autorizado é
    // adiado para o shown.bs.modal (coordenado pelo lifecycle).
    if (this.modalPhase === 'opening') {
      // Bloqueia a fila global DURANTE o intervalo de fechamento adiado:
      // até o hide() autorizado ser solicitado, este modal permanece
      // visível e nenhum sucessor pode abrir. Chamadas repetidas de close()
      // não adquiram bloqueios adicionais (??=).
      this.releaseDeferredClose ??= holdModalQueue();
      this.pendingCloseDuringOpening = true;
      return;
    }

    this.requestAuthorizedClose();
  }

  /**
   * Solicita o fechamento programático AUTORIZADO: marca o elemento antes
   * do hide() (a diretiva `appAccessibleModal` consulta a marca e não
   * cancela o hide.bs.modal durante pendência) e consome a marca na rede
   * de segurança caso o hide() não produza o evento hide.bs.modal.
   */
  private requestAuthorizedClose(): void {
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
    // Marca a destruição ANTES de cancelar: o finalize seguro da
    // transição em andamento não pode disparar novos fechamentos.
    this.destroyed = true;

    // Cancela abertura agendada se ainda não disparou.
    this.cancelScheduledOpen?.();
    this.cancelScheduledOpen = undefined;

    // Um fechamento adiado durante a abertura não pode mais ser executado.
    this.pendingCloseDuringOpening = false;

    try {
      // Destruição coordenada com o ciclo de vida do Bootstrap: a instância
      // só é descartada quando a transição em andamento termina (nenhum
      // callback assíncrono acessa uma instância destruída). Os listeners de
      // finalização sobrevivem à destruição do componente (não são vinculados
      // ao DestroyRef).
      disposeModalSafely(
        this.modalElement.nativeElement,
        this.modalInstance,
        this.modalPhase,
      );
    } finally {
      // Libera o bloqueio temporário da fila APENAS depois de assumir a
      // destruição segura: se a destruição for coordenada (transição em
      // andamento), a finalização segura retem a fila; em caso de exceção a
      // fila nunca fica permanentemente presa.
      this.releaseDeferredClose?.();
      this.releaseDeferredClose = undefined;
    }

    this.modalInstance = null;
  }
}