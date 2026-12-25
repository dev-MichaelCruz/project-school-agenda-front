import { Observable } from 'rxjs';

/**
 * Subconjunto mínimo da API do Bootstrap Modal usada no app, para eliminar
 * os `any` dos `declare var bootstrap`. O modal continua sendo o do Bootstrap
 * carregado globalmente (via angular.json scripts), porém tipado.
 */
export interface BootstrapModalLike {
  show(): void;
  hide(): void;
  /** Destrói a instância e limpa backdrop/classes do body. */
  dispose(): void;
  /** Eventos de ciclo de vida do Bootstrap (show/hide/shown/hidden). */
  on(event: string, handler: () => void): void;
  off(event: string, handler: () => void): void;
  /** Indica se o modal está atualmente aberto. */
  readonly _isShown?: boolean;
}

export interface BootstrapGlobal {
  Modal: new (element: HTMLElement) => BootstrapModalLike;
}

/** Retorna o Bootstrap global, se o script estiver carregado. */
export function getBootstrap(): BootstrapGlobal | undefined {
  return (globalThis as { bootstrap?: BootstrapGlobal }).bootstrap;
}

/** Cria a instância do modal Bootstrap, se o script estiver carregado. */
export function createBootstrapModal(element: HTMLElement | null): BootstrapModalLike | null {
  const bootstrap = getBootstrap();
  return bootstrap && element ? new bootstrap.Modal(element) : null;
}

/**
 * Marca de fechamento autorizado (programático) do modal.
 *
 * O `ConfirmModal.close()` é o fechamento AUTORIZADO após uma operação
 * bem-sucedida e não pode ser bloqueado pela diretiva `appAccessibleModal`
 * (cujo input `fecharBloqueado` ainda reflete o valor antigo — `pending=true`
 * — porque o signal do pai ainda não propagou neste tick). A marca é colocada
 * no próprio elemento antes de `hide()` e consumida no `hide.bs.modal`:
 * - a diretiva a consulta e NÃO cancela o evento (bloqueio não se aplica);
 * - a serial de fechamento a consome e ENTRA na coordenação do ciclo de
 *   vida (`beginModalClosing`) — a autorização apenas dispensa o
 *   bloqueio, não o `hidden.bs.modal`: um modal sucessor agendado só abre
 *   depois que este evento hidden é emitido.
 *
 * O fechamento solicitado pelo usuário (ESC, backdrop, X, Cancelar) NÃO
 * coloca a marca: permanece bloqueável pela diretiva durante operações
 * pendentes (evento cancelado não inicia a serial).
 */
const AUTORIZADO_ATTR = 'data-modal-close-autorizado';

/** Marca o elemento como alvo de um fechamento autorizado. */
export function markAuthorizedClose(element: HTMLElement): void {
  element.setAttribute(AUTORIZADO_ATTR, '');
}

/**
 * Verifica se o elemento está marcado para fechamento autorizado (sem
 * consumir a marca — a remoção é responsabilidade de quem orquestra o
 * fechamento, no mesmo evento `hide.bs.modal`).
 */
export function hasAuthorizedClose(element: HTMLElement): boolean {
  return element.hasAttribute(AUTORIZADO_ATTR);
}

/**
 * Verifica e CONSOME a marca de fechamento autorizado do elemento.
 * Consumir (remover) garante que a marca pertence a apenas UM evento hide —
 * um fechamento autorizado não "contamina" esconde posteriores.
 */
export function consumeAuthorizedClose(element: HTMLElement): boolean {
  if (!element.hasAttribute(AUTORIZADO_ATTR)) return false;
  element.removeAttribute(AUTORIZADO_ATTR);
  return true;
}

/**
 * Serial de fechamento global (compartilhado por todos os modais).
 *
 * Coordenação por fases:
 * - `beginModalClosing(element)` é chamado no `hide.bs.modal` do modal
 *   (início real do fechamento, não no fim);
 * - a fila é liberada no `hidden.bs.modal` DO MESMO elemento — o hidden de
 *   outro modal nunca libera a fila de um fechamento em andamento;
 * - o timeout de segurança (350ms) é apenas rede de proteção contra eventos
 *   perdidos (ex.: modal destruído no meio da animação), nunca a garantia
 *   principal de fim de animação.
 *
 * Registro e remoção usam a MESMA instância: o listener é registrado no
 * elemento e também removido do elemento (inclusive no caminho do timeout
 * de segurança e na substituição por um fechamento mais novo do mesmo
 * elemento) — nunca em uma instância diferente.
 *
 * Modelado como objeto único (e não Promise reatribuída) para que o estado
 * seja consistente mesmo com testes que criam/destroem componentes no mesmo
 * ciclo de eventos.
 */
const closingSerial: {
  pending: boolean;
  element: HTMLElement | null;
  onHidden: () => void;
  safety: ReturnType<typeof setTimeout> | undefined;
} = { pending: false, element: null, onHidden: () => undefined, safety: undefined };

/**
 * Informa ao serial que o modal `element` entrou em fase de fechamento
 * (`hide.bs.modal`). A fila permanece pendente até o `hidden.bs.modal`
 * deste mesmo elemento ou até o timeout de segurança.
 */
export function beginModalClosing(element: HTMLElement): void {
  // Fechamento novo substitui eventual pendência anterior (do MESMO elemento
  // ou de OUTRO): remove listener/timeout antigos para que callbacks
  // obsoletos de um fechamento anterior nunca liberem a fila do fechamento
  // mais recente — e para não deixar listeners/timers órfãos no elemento
  // anterior (vazamento se ele for reutilizado ou nunca emitir hidden).
  if (closingSerial.pending && closingSerial.element && closingSerial.element !== element) {
    releaseListener(closingSerial.element);
    clearTimeout(closingSerial.safety);
    closingSerial.safety = undefined;
  } else {
    // Fechamento do MESMO elemento: remove listener antigo (o serial só
    // guarda uma pendência por vez; o timeout anterior é substituído abaixo).
    releaseListener(element);
  }

  closingSerial.pending = true;
  closingSerial.element = element;

  // Liberação correta: hidden do MESMO modal que iniciou o fechamento.
  // O evento é despachado no elemento (bubbles:false por padrão), então um
  // evento de OUTRO elemento nunca alcança este listener — isolamento por
  // elemento sem listeners globais.
  closingSerial.onHidden = (): void => releaseClosing(element);

  // Registro e remoção na MESMA instância (o elemento).
  element.addEventListener('hidden.bs.modal', closingSerial.onHidden, { once: true });

  // Rede de segurança: se o hidden deste modal nunca chegar (elemento
  // removido do DOM, animação cancelada), libera após 350ms. O cleanup
  // remove o listener do elemento pelo MESMO caminho.
  closingSerial.safety = setTimeout(() => releaseClosing(element), 350);
}

/**
 * Libera o serial de fechamento do elemento `element` — só se ele ainda for
 * o elemento em fechamento (callbacks de fechamentos antigos não liberam
 * fechamentos mais recentes). Idempotente: hidden + timeout repetidos não
 * têm efeito colateral, e o listener é sempre removido da mesma instância
 * em que foi registrado.
 */
function releaseClosing(element: HTMLElement): void {
  if (!closingSerial.pending || closingSerial.element !== element) return;

  releaseListener(element);
  clearTimeout(closingSerial.safety);
  closingSerial.safety = undefined;
  closingSerial.pending = false;
  closingSerial.element = null;
  closingSerial.onHidden = () => undefined;
}

/** Remove o listener do elemento usando a mesma instância do registro. */
function releaseListener(element: HTMLElement): void {
  element.removeEventListener('hidden.bs.modal', closingSerial.onHidden);
}

/**
 * Encerra imediatamente o fechamento em andamento (se houver), removendo o
 * listener do elemento pendente e o timeout de segurança. Uso exclusivo em
 * testes: o serial é um singleton de módulo que sobrevive entre casos de
 * teste — sem este reset, um teste que inicie um fechamento sem despachar
 * o `hidden` deixaria a fila pendente para sempre e os testes seguintes
 * veriam suas aberturas adiadas por ela.
 */
export function resetClosingSerial(): void {
  if (closingSerial.pending && closingSerial.element) {
    releaseListener(closingSerial.element);
  }
  clearTimeout(closingSerial.safety);
  closingSerial.pending = false;
  closingSerial.element = null;
  closingSerial.onHidden = () => undefined;
  closingSerial.safety = undefined;
}

/**
 * Função de cancelamento sem efeito (no-op) — usada quando não há nada
 * para cancelar (ação já disparada ou imediata).
 */
// eslint-disable-next-line @typescript-eslint/no-empty-function -- no-op intencional: não há nada a cancelar quando a ação já disparou.
const noop = (): void => {};

/**
 * Agenda `action` respeitando a fila de fechamento. Se nenhum modal está
 * fechando, executa imediatamente (comportamento síncrono preservado); caso
 * contrário, dispara após o `hidden.bs.modal` do modal em fechamento ou,
 * em último caso, no timeout de segurança do serial.
 *
 * Retorna uma função de cancelamento: se o componente for destruído antes
 * de a ação disparar, o callback é descartado (evita show() em elemento
 * removido do DOM).
 */
export function scheduleWhenModalsReady(action: () => void): () => void {
  if (!closingSerial.pending) {
    // Nenhum fechamento em andamento: executa já, mantendo o contrato
    // síncrono (o caller conta com show() imediato).
    action();
    return noop;
  }

  let fired = false;
  let cancelled = false;

  // Elemento alvo capturado EXPLICITAMENTE no agendamento: o cleanup do
  // cancelamento não pode ler `closingSerial.element`, que pode ter sido
  // alterado ou limpo por outro beginModalClosing/release entre a criação
  // do agendamento e o cancelamento — isso removeria o listener do elemento
  // errado e deixaria um listener órfão (ou não removeria este).
  const target = closingSerial.element;

  const run = (): void => {
    if (fired || cancelled) return;
    fired = true;
    if (target) {
      target.removeEventListener('hidden.bs.modal', onHidden);
    }
    clearTimeout(safety);
    action();
  };

  // Liberação da fila: dispara com o hidden do MESMO modal em fechamento
  // (listener no elemento — um evento de outro elemento nunca alcança).
  const onHidden = (): void => run();

  // Rede de segurança: se o evento hidden nunca chegar, executa após o
  // timeout do serial (350ms após beginModalClosing).
  const safety = setTimeout(run, 350);

  if (target) {
    target.addEventListener('hidden.bs.modal', onHidden);
  }

  return () => {
    if (fired) return;
    cancelled = true;
    // Remove o listener do MESMO elemento em que foi registrado.
    if (target) {
      target.removeEventListener('hidden.bs.modal', onHidden);
    }
    clearTimeout(safety);
  };
}

/**
 * Converte os eventos de ciclo de vida `hide.bs.modal` e
 * `hidden.bs.modal` do elemento em um Observable para o componente
 * orquestrar show/hide sem sobrescrever listeners de outros handlers.
 *
 * Os listeners são POR ELEMENTO (sem listeners globais indiscriminados no
 * document): cada modal coordena apenas o próprio ciclo.
 *
 * O `disposed` completa o Observable SEM tocar em `document.body` nem em
 * backdrops globais: a limpeza do body é responsabilidade exclusiva do
 * `dispose()` da instância do modal (Bootstrap), que remove apenas os
 * recursos do próprio modal. Uma limpeza indiscriminada apagaria o estado
 * de outros modais abertos (backdrop, classe modal-open) — inclusive em
 * testes que criam e destroem componentes no mesmo ciclo.
 */
export function modalLifecycleEvents(
  element: HTMLElement,
): Observable<'hide' | 'hidden'> {
  return new Observable<'hide' | 'hidden'>((subscriber) => {
    const hide = (event: Event): void => {
      // Um hide CANCELADO (defaultPrevented=true) nunca completa: o
      // Bootstrap aborta o fechamento e o `hidden.bs.modal` nunca chega.
      // Não notifica o 'hide' nesse caso — o componente não deve iniciar a
      // fila de fechamento para um fechamento que foi abortado, pois a
      // fila ficaria pendente até o timeout de segurança (o modal nunca
      // libera e aberturas subsequentes são retidas sem motivo).
      if (event.defaultPrevented) return;
      subscriber.next('hide');
    };
    const hidden = (): void => subscriber.next('hidden');
    const destroyed = (): void => subscriber.complete();

    element.addEventListener('hide.bs.modal', hide);
    element.addEventListener('hidden.bs.modal', hidden);
    element.addEventListener('disposed', destroyed);

    return () => {
      element.removeEventListener('hide.bs.modal', hide);
      element.removeEventListener('hidden.bs.modal', hidden);
      element.removeEventListener('disposed', destroyed);
    };
  });
}

/** Dispara o evento nativo `disposed` no elemento do modal. */
export function dispatchModalDisposed(element: HTMLElement): void {
  element.dispatchEvent(new CustomEvent('disposed'));
}