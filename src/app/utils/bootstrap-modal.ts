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
 * Agenda `action` respeitando a fila de fechamento. Se nenhum modal está
 * fechando, executa imediatamente (comportamento síncrono preservado); caso
 * contrário, dispara após o `hidden.bs.modal` do modal em fechamento ou,
 * em último caso, no timeout de segurança do serial.
 */
export function scheduleWhenModalsReady(action: () => void): void {
  if (!closingSerial.pending) {
    // Nenhum fechamento em andamento: executa já, mantendo o contrato
    // síncrono (o caller conta com show() imediato).
    action();
    return;
  }

  let fired = false;
  const run = (): void => {
    if (fired) return;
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
}

/**
 * Converte o evento `hidden.bs.modal` em um Observable para o componente
 * orquestrar show/hide sem sobrescrever listeners de outros handlers.
 *
 * Também observa a limpeza de body no `dispose` do componente: nesse caso
 * apenas limpa backdrop/classes órfãs e completa o Observable — SEM emitir
 * `next`. Emitir aqui faria o serial de fechamento marcar "pendente" sempre
 * que um componente com modal é destruído (ex.: entre testes), adiando o
 * show() do próximo modal sem que houver animação de fechamento real.
 */
export function modalHiddenEvents(element: HTMLElement): Observable<void> {
  return new Observable<void>((subscriber) => {
    const hidden = (): void => subscriber.next();
    const destroyed = (): void => {
      document.body.classList.remove('modal-open');
      document
        .querySelectorAll<HTMLElement>('.modal-backdrop')
        .forEach((backdrop) => backdrop.remove());
      subscriber.complete();
    };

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