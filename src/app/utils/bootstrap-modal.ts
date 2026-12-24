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
 * Se outro modal tenta abrir enquanto o atual está fechando, aguarda o
 * evento `hidden.bs.modal` (ou o timeout de segurança) antes de chamar
 * `show()` — evita o clássico conflito do Bootstrap em que o backdrop do
 * modal que fecha apaga o modal que abriu.
 *
 * Modelado como objeto único (e não Promise reatribuída) para que o estado
 * seja consistente mesmo com testes que criam/destroem componentes no mesmo
 * ciclo de eventos.
 */
const closingSerial = { pending: false };

/** Informa ao serial que um modal entrou em fase de fechamento. */
export function beginModalClosing(): void {
  closingSerial.pending = true;

  const safety = setTimeout(() => {
    closingSerial.pending = false;
    document.removeEventListener('hidden.bs.modal', onHidden);
  }, 350);

  const onHidden = (): void => {
    clearTimeout(safety);
    closingSerial.pending = false;
    document.removeEventListener('hidden.bs.modal', onHidden);
  };

  document.addEventListener('hidden.bs.modal', onHidden, { once: true });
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
  const run = (): void => {
    if (fired || cancelled) return;
    fired = true;
    document.removeEventListener('hidden.bs.modal', onHidden);
    clearTimeout(safety);
    action();
  };

  const onHidden = (): void => run();

  // Fallback: se o evento hidden nunca chegar, executa após o timeout do
  // serial (350ms após beginModalClosing).
  const safety = setTimeout(run, 350);

  document.addEventListener('hidden.bs.modal', onHidden, { once: true });

  return () => {
    if (fired) return;
    cancelled = true;
    document.removeEventListener('hidden.bs.modal', onHidden);
    clearTimeout(safety);
  };
}

/**
 * Converte eventos `hidden.bs.modal` do elemento em um Observable para o
 * componente orquestrar show/hide sem sobrescrever listeners de outros
 * handlers.
 *
 * O `disposed` completa o Observable SEM tocar em `document.body` nem em
 * backdrops globais: a limpeza do body é responsabilidade exclusiva do
 * `dispose()` da instância do modal (Bootstrap), que remove apenas os
 * recursos do próprio modal. Uma limpeza indiscriminada apagaria o estado
 * de outros modais abertos (backdrop, classe modal-open) — inclusive em
 * testes que criam e destroem componentes no mesmo ciclo.
 */
export function modalHiddenEvents(element: HTMLElement): Observable<void> {
  return new Observable<void>((subscriber) => {
    const hidden = (): void => subscriber.next();
    const destroyed = (): void => subscriber.complete();

    element.addEventListener('hidden.bs.modal', hidden);
    element.addEventListener('disposed', destroyed);

    return () => {
      element.removeEventListener('hidden.bs.modal', hidden);
      element.removeEventListener('disposed', destroyed);
    };
  });
}

/** Dispara o evento nativo `disposed` no elemento do modal. */
export function dispatchModalDisposed(element: HTMLElement): void {
  element.dispatchEvent(new CustomEvent('disposed'));
}