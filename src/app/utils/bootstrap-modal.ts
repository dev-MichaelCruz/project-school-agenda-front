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
 * A liberação da fila escuta o `hidden.bs.modal` no DOCUMENTO: o Bootstrap
 * despacha o evento no elemento (que é filho do body), então o evento sobe
 * por propagação até o document. O handler compara `event.target` com o
 * elemento em fechamento — um evento de outro modal nunca libera a fila.
 *
 * Modelado como objeto único (e não Promise reatribuída) para que o estado
 * seja consistente mesmo com testes que criam/destroem componentes no mesmo
 * ciclo de eventos.
 */
const closingSerial = { pending: false, element: null as HTMLElement | null };

/**
 * Informa ao serial que o modal `element` entrou em fase de fechamento
 * (`hide.bs.modal`). A fila permanece pendente até o `hidden.bs.modal`
 * deste mesmo elemento ou até o timeout de segurança.
 */
export function beginModalClosing(element: HTMLElement): void {
  closingSerial.pending = true;
  closingSerial.element = element;

  let released = false;

  const release = (): void => {
    if (released) return;
    released = true;
    closingSerial.pending = false;
    closingSerial.element = null;
    document.removeEventListener('hidden.bs.modal', onHidden);
    clearTimeout(safety);
  };

  // Liberação correta: hidden do MESMO modal que iniciou o fechamento.
  // O evento é despachado no elemento (bubbles:false por padrão), então um
  // evento de OUTRO elemento nunca alcança este listener — isolamento por
  // elemento sem listeners globais.
  const onHidden = (): void => release();

  // Rede de segurança: se o hidden deste modal nunca chegar (elemento
  // removido do DOM, animação cancelada), libera após 350ms.
  const safety = setTimeout(release, 350);

  element.addEventListener('hidden.bs.modal', onHidden, { once: true });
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
export function modalLifecycleEvents(element: HTMLElement): Observable<'hide' | 'hidden'> {
  return new Observable<'hide' | 'hidden'>((subscriber) => {
    const hide = (): void => subscriber.next('hide');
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