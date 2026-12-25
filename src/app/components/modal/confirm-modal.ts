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

  /**
   * Recursos do body (backdrop e bloqueio de rolagem) criados pelo
   * Bootstrap para ESTE modal. São coordenados na destruição: o
   * `dispose()` da instância não garante essa limpeza quando a transição
   * de fechamento está em andamento.
   */
  private bodyResources: HTMLElement[] = [];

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
    //   serial como pendente ANTES da animação terminar). Isso vale para
    //   TODOS os fechamentos efetivamente não cancelados, INCLUSIVE o
    //   programático autorizado: a autorização apenas permite que o evento
    //   ULTRAPASSE o bloqueio de pending — ela não dispensa a coordenação
    //   do ciclo de vida (sem isso, o modal sucessor abriria antes do
    //   hidden deste, exibindo dois modais simultaneamente).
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
        if (phase === 'disposed') {
          // Destruição durante uma transição do Bootstrap em andamento: o
          // hidden nunca chegará. A limpeza dos recursos do body é
          // coordenada aqui (após o dispose da instância) e a fila é
          // liberada pelo evento disposed — sem este caminho, um
          // componente destruído no meio do fechamento deixaria o body com
          // a rolagem bloqueada.
          this.cleanupBodyResources();
          return;
        }
        this.visivel.set(false);
      });
  }

  /** Registra os recursos do body criados pelo Bootstrap na abertura. */
  private captureBodyResources(): void {
    this.bodyResources = Array.from(
      document.body.querySelectorAll<HTMLElement>('.modal-backdrop'),
    );
    if (document.body.classList.contains('modal-open')) {
      this.bodyResources.push(document.body);
    }
  }

  /**
   * Remove SOMENTE os recursos do body criados para este modal (backdrops
   * registrados na abertura e o bloqueio de rolagem). Não limpa o body de
   * forma indiscriminada: outros modais abertos mantêm seus recursos.
   */
  private cleanupBodyResources(): void {
    for (const resource of this.bodyResources) {
      if (resource === document.body) {
        document.body.classList.remove('modal-open');
        document.body.style.removeProperty('overflow');
        document.body.style.removeProperty('padding-right');
      } else {
        resource.remove();
      }
    }
    this.bodyResources = [];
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
      // Recursos do body (backdrop/bloqueio de rolagem) já criados pelo
      // show(): registrados para coordenação na destruição.
      this.captureBodyResources();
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
   * Este é o fechamento PROGRAMÁTICO AUTORIZADO (chamado pelo pai após
   * sucesso da operação). Ele é marcado no elemento antes de `hide()`:
   * - a diretiva `appAccessibleModal` consulta a marca e NÃO cancela o
   *   `hide.bs.modal`, mesmo com `pending=true` ainda propagado (o input
   *   não atualizou neste tick);
   * - o `hide.bs.modal` do componente consome a marca e ENTRA na fila de
   *   fechamento (beginModalClosing): a coordenação do ciclo de vida vale
   *   para todo fechamento não cancelado — a autorização apenas permite
   *   que o evento ultrapasse o bloqueio, não dispensa o `hidden`.
   *
   * O bloqueio de fechamento do usuário (ESC, backdrop, X, Cancelar)
   * permanece exclusivo da diretiva via `fecharBloqueado`: esses caminhos
   * não marcam o elemento e continuam bloqueados durante operação pendente.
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
    // hide.bs.modal (instância já invisível, por exemplo), a marca não
    // seria consumida pelo listener e permaneceria ativa no elemento — o
    // que abriria caminho para um fechamento não autorizado futuro.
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
    // Destruição coordenada com o ciclo de vida: o evento disposed permite
    // que o observer finalize a limpeza dos recursos do body deste modal
    // (necessária quando o dispose ocorre no meio de uma transição, em que
    // o hidden nunca chega) e libere a fila de fechamento do serial.
    dispatchModalDisposed(this.modalElement.nativeElement);
  }
}