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

/**
 * Tempo de recuperação de instância ABANDONADA do serial de fechamento.
 * Não autoriza a abertura: quando disparado, libera a fila SOMENTE se o
 * elemento em fechamento foi desconectado do DOM (instância destruída sem
 * o evento disposed). Uma animação prolongada com o elemento conectado
 * mantém a fila retida até o `hidden.bs.modal` do elemento.
 */
const ABANDONED_RECOVERY_MS = 350;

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
 * - o timeout de recuperação (350ms) é apenas rede de proteção para
 *   instâncias ABANDONADAS (elemento desconectado do DOM): ele libera a
 *   fila E notifica a coleção central de aberturas agendadas — nunca a
 *   garantia principal de fim de animação (elemento conectado mantém a fila
 *   retida até o hidden).
 *
 * Fila de abertura CENTRALIZADA (rodada 8): `scheduleWhenModalsReady()`
 * registra callbacks em `pendingOpens` — sem listeners individuais nos
 * elementos capturados no agendamento. A liberação (`releaseClosing`) é o
 * ÚNICO ponto que notifica os callbacks: eventos de fechamentos antigos,
 * timers antigos ou elementos substituídos nunca liberam a fila.
 *
 * Cada fechamento recebe uma `generation` própria (identidade): timers e
 * eventos são sempre verificados contra a geração vigente — um timer
 * antigo nunca libera uma operação mais recente. Os callbacks agendados,
 * por sua vez, pertencem à fila (não à geração): se um callback inicia um
 * NOVO fechamento durante a liberação, os demais permanecem na fila até a
 * liberação correspondente (drain FIFO com reavaliação do estado).
 *
 * A recuperação de instância ABANDONADA é PERIÓDICA (ciclo de
 * `ABANDONED_RECOVERY_MS`) enquanto o fechamento permanece pendente: uma
 * checagem única no timeout não cobre a remoção do elemento do DOM depois
 * dela. Cada ciclo reagenda-se e valida a geração antes de agir.
 *
 * Modelado como objeto único (e não Promise reatribuída) para que o estado
 * seja consistente mesmo com testes que criam/destroem componentes no mesmo
 * ciclo de eventos.
 */
const closingSerial: {
  pending: boolean;
  element: HTMLElement | null;
  generation: number;
  onHidden: () => void;
  onDisposed: () => void;
  safety: ReturnType<typeof setTimeout> | undefined;
  /** Coleção central de aberturas agendadas (notificada na liberação). */
  pendingOpens: (() => void)[];
} = {
  pending: false,
  element: null,
  generation: 0,
  onHidden: () => undefined,
  onDisposed: () => undefined,
  safety: undefined,
  pendingOpens: [],
};

/**
 * Retenção temporária da fila durante a destruição CONTROLADA de um modal
 * (`disposeModalSafely`): enquanto houver um teardown em andamento, a fila
 * não libera — um timer de recuperação ou um elemento desconectado não
 * encerram um fechamento que já está sendo finalizado de forma segura.
 * Cada retenção recebe um token próprio (`holdModalQueue`) e, ao ser
 * liberada, o drain da fila é reavaliado.
 */
const teardownHolds = new Set<symbol>();

/** Guarda de reentrância do drain (um callback nunca reentra no loop). */
let draining = false;

/**
 * A fila está bloqueada? Pendência de fechamento em andamento OU retenção
 * de teardown ativo — o estado é sempre consultado ANTES de cada callback.
 */
function isQueueBlocked(): boolean {
  return closingSerial.pending || teardownHolds.size > 0;
}

/**
 * Drena a fila de aberturas agendadas: executa os callbacks pendentes um a
 * um (FIFO), consultando o estado ATUAL da fila antes de cada callback. Se
 * um callback inicia um novo fechamento (nova pendência) ou uma retenção de
 * teardown é ativada, os callbacks REMANESCENTES permanecem na fila — não
 * são descartados nem executados fora de hora.
 *
 * A reentrância é impossível: `draining` é reposto no `finally` e um
 * callback que tente iniciar outro drain retorna imediatamente.
 */
function drainPendingOpens(): void {
  if (draining || isQueueBlocked()) return;

  draining = true;

  try {
    while (!isQueueBlocked() && closingSerial.pendingOpens.length > 0) {
      const callback = closingSerial.pendingOpens.shift();
      callback?.();
    }
  } finally {
    draining = false;
  }
}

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
    removeDisposedListener(closingSerial.element);
    clearTimeout(closingSerial.safety);
    closingSerial.safety = undefined;
  } else {
    // Fechamento do MESMO elemento: um novo fechamento também cancela o
    // listener, o timer de recuperação e a recuperação por destruição da
    // operação anterior (o serial só guarda uma pendência por vez).
    releaseListener(element);
    removeDisposedListener(element);
    clearTimeout(closingSerial.safety);
    closingSerial.safety = undefined;
  }

  // NOVA identidade de fechamento: qualquer callback (listener ou timer)
  // registrado para a geração anterior torna-se inócuo — eventos e timers
  // antigos nunca liberam a operação mais recente.
  const generation = ++closingSerial.generation;

  closingSerial.pending = true;
  closingSerial.element = element;

  // Liberação principal (evento de conclusão): hidden.bs.modal do MESMO
  // modal que iniciou o fechamento. O evento é despachado no elemento
  // (bubbles:false por padrão), então um evento de OUTRO elemento nunca
  // alcança este listener — isolamento por elemento sem listeners globais.
  closingSerial.onHidden = (): void => releaseClosing(element, generation);

  // Registro e remoção na MESMA instância (o elemento).
  element.addEventListener('hidden.bs.modal', closingSerial.onHidden, { once: true });

  // Destruição explícita (dispose do componente): recupera a fila
  // imediatamente — o modal foi descartado e o hidden nunca chegará.
  closingSerial.onDisposed = (): void => releaseClosing(element, generation);
  element.addEventListener('disposed', closingSerial.onDisposed);

  // Rede de segurança — APENAS recuperação de instância abandonada: uma
  // animação prolongada mantém a fila retida (o decurso do tempo não é
  // autorização suficiente para abrir outro modal). Cada ciclo distingue a
  // instância destruída (elemento desconectado do DOM → liberada aqui) da
  // animação ainda em andamento (elemento conectado → fila permanece
  // pendente até o hidden do elemento). A checagem é PERIÓDICA: uma
  // remoção do elemento que ocorra DEPOIS de uma checagem (ex.: após a
  // primeira) ainda é recuperada no ciclo seguinte — um timeout único
  // prenderia a fila permanentemente. A geração é validada a cada ciclo:
  // um timer antigo nunca libera um fechamento mais recente.
  const scheduleRecoveryCheck = (): void => {
    closingSerial.safety = setTimeout(() => {
      if (closingSerial.generation !== generation) return;
      if (!element.isConnected) {
        releaseClosing(element, generation);
        return;
      }
      // Elemento ainda conectado (animação em andamento): reagenda a
      // checagem de abandono — a fila segue retida até o hidden do
      // elemento ou até a detecção da desconexão em ciclo posterior.
      scheduleRecoveryCheck();
    }, ABANDONED_RECOVERY_MS);
  };
  scheduleRecoveryCheck();
}

/**
 * ÚNICO ponto de liberação da fila: encerra o fechamento e NOTIFICA os
 * callbacks de abertura pendentes. Só libera quando o elemento E a geração
 * conferem (eventos/timers de fechamentos antigos não liberam fechamentos
 * mais recentes — a substituição de um fechamento por outro preserva os
 * callbacks já agendados, que pertencem à fila, não ao elemento).
 * Idempotente: hidden + timeout repetidos não têm efeito colateral, e o
 * listener é sempre removido da mesma instância em que foi registrado.
 */
function releaseClosing(element: HTMLElement, generation: number): void {
  if (
    !closingSerial.pending ||
    closingSerial.element !== element ||
    closingSerial.generation !== generation
  ) {
    return;
  }

  closingSerial.pending = false;
  closingSerial.element = null;

  // Cleanup completo na MESMA instância em que os listeners foram
  // registrados (hidden, disposed e timer de recuperação).
  const { onHidden, onDisposed } = closingSerial;
  closingSerial.onHidden = () => undefined;
  closingSerial.onDisposed = () => undefined;
  element.removeEventListener('hidden.bs.modal', onHidden);
  element.removeEventListener('disposed', onDisposed);
  clearTimeout(closingSerial.safety);
  closingSerial.safety = undefined;

  // Notificação da fila CENTRAL de aberturas via drain FIFO: cada callback
  // é removido da fila ANTES da execução e o estado da fila é reavaliado a
  // cada iteração — se um callback inicia outro fechamento (nova pendência),
  // os demais callbacks permanecem na fila até a liberação correspondente
  // (nada é perdido nem executado fora de hora).
  drainPendingOpens();
}

/**
 * Retém a fila de aberturas durante a destruição controlada de um modal
 * (`disposeModalSafely`): enquanto houver retenção ativa, a fila não libera
 * — nem eventos, nem timers de recuperação liberam prematuramente um
 * teardown controlado.
 *
 * A função retornada libera a retenção deste token específico (idempotente:
 * chamadas repetidas não têm efeito) e, se a fila deixou de estar bloqueada,
 * reavalia o drain.
 */
export function holdModalQueue(): () => void {
  const token = Symbol();
  teardownHolds.add(token);

  return (): void => {
    if (teardownHolds.delete(token)) {
      drainPendingOpens();
    }
  };
}

/** Remove o listener do elemento usando a mesma instância do registro. */
function releaseListener(element: HTMLElement): void {
  element.removeEventListener('hidden.bs.modal', closingSerial.onHidden);
}

/** Remove o listener de destruição usando a mesma instância do registro. */
function removeDisposedListener(element: HTMLElement): void {
  element.removeEventListener('disposed', closingSerial.onDisposed);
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
    const { onHidden, onDisposed } = closingSerial;
    closingSerial.element.removeEventListener('hidden.bs.modal', onHidden);
    closingSerial.element.removeEventListener('disposed', onDisposed);
  }
  clearTimeout(closingSerial.safety);
  closingSerial.pending = false;
  closingSerial.element = null;
  closingSerial.onHidden = () => undefined;
  closingSerial.onDisposed = () => undefined;
  closingSerial.safety = undefined;
  // Os callbacks de abertura pendentes pertencem à fila: o reset os descarta
  // junto com a pendência (nenhuma liberação futura os executa).
  closingSerial.pendingOpens = [];
  // Retenção de teardown e guarda de drain também pertencem ao estado da
  // fila: o reset os reinicializa (nenhum hold órfão bloqueia a fila de um
  // teste/operação seguinte).
  teardownHolds.clear();
  draining = false;
}

/**
 * Função de cancelamento sem efeito (no-op) — usada quando não há nada
 * para cancelar (ação já disparada ou imediata).
 */
// eslint-disable-next-line @typescript-eslint/no-empty-function -- no-op intencional: não há nada a cancelar quando a ação já disparou.
const noop = (): void => {};

/**
 * Agenda `action` respeitando a fila de fechamento. Se nenhum modal está
 * fechando (nem retenção de teardown ativa), executa imediatamente
 * (comportamento síncrono preservado); caso contrário, o callback entra na
 * coleção central e é executado pelo drain FIFO da liberação do serial
 * (hidden.bs.modal do elemento em fechamento, destruição ou recuperação de
 * instância abandonada).
 *
 * Retorna uma função de cancelamento individual: se o componente for
 * destruído antes de a ação disparar, o callback é removido da fila
 * (evita show() em elemento removido do DOM).
 */
export function scheduleWhenModalsReady(action: () => void): () => void {
  // A decisão de liberação é CENTRALIZADA no serial de fechamento: este
  // agendamento apenas registra um callback na coleção central de aberturas
  // pendentes — sem listeners individuais nos elementos, sem timer próprio
  // e sem execução independente do `hidden.bs.modal` do elemento em
  // fechamento (o decurso do tempo não autoriza a abertura).
  if (!isQueueBlocked()) {
    // Nenhum fechamento em andamento (nem retenção de teardown): executa já,
    // mantendo o contrato síncrono (o caller conta com show() imediato).
    action();
    return noop;
  }

  let cancelled = false;

  // Callback registrado na coleção CENTRAL: pertence à fila, não ao elemento
  // capturado no agendamento. Quando a liberação ocorre (hidden do elemento
  // atual, destruição ou recuperação de instância abandonada), o drain
  // FIFO executa os callbacks pendentes — a substituição de um fechamento
  // não perde callbacks agendados e eventos de fechamentos antigos não os
  // disparam. O callback marca-se como executado ANTES de chamar a ação:
  // mesmo se a ação disparar outro fechamento (nova pendência), este
  // callback nunca é reexecutado.
  const callback = (): void => {
    if (cancelled) return;

    cancelled = true;
    action();
  };

  closingSerial.pendingOpens.push(callback);

  // Fila bloqueada → o callback permanece agendado. Fila livre (ex.: o
  // fechamento foi liberado entre o push e a chamada) → o drain executa.
  drainPendingOpens();

  return (): void => {
    if (cancelled) return;

    cancelled = true;

    // Remoção individual deste callback da coleção central (índice
    // verificado na remoção: outros callbacks podem ter sido adicionados
    // depois).
    const index = closingSerial.pendingOpens.indexOf(callback);

    if (index !== -1) {
      closingSerial.pendingOpens.splice(index, 1);
    }
  };
}

/**
 * Fases reais do ciclo de vida do modal (observáveis via
 * `modalLifecycleEvents`): a coordenada de destruição segura
 * (`disposeModalSafely`) precisa saber em que fase o modal está para
 * finalizar a instância sem deixar callbacks assíncronos do Bootstrap
 * acessarem uma instância destruída.
 */
export type ModalPhase = 'hidden' | 'opening' | 'shown' | 'closing';

/**
 * Converte os eventos de ciclo de vida do Bootstrap do elemento
 * (`show.bs.modal`, `shown.bs.modal`, `hide.bs.modal`,
 * `hidden.bs.modal`) em um Observable para o componente orquestrar
 * show/hide sem sobrescrever listeners de outros handlers.
 *
 * Os listeners são POR ELEMENTO (sem listeners globais indiscriminados no
 * document): cada modal coordena apenas o próprio ciclo.
 *
 * Eventos CANCELADOS não geram fase: um `show.bs.modal` ou `hide.bs.modal`
 * com defaultPrevented não notifica a fase ('opening'/'closing') — a fase
 * intermediária só existe para a transição que está de fato em andamento.
 *
 * A fase `disposed` é NOTIFICADA no evento `disposed` do elemento (antes de
 * completar o Observable): a finalização segura da instância é coordenada
 * por `disposeModalSafely`. O utilitário não limpa o body diretamente: uma
 * limpeza indiscriminada apagaria o estado de outros modais abertos.
 */
export function modalLifecycleEvents(
  element: HTMLElement,
): Observable<'show' | 'shown' | 'hide' | 'hidden' | 'disposed'> {
  return new Observable<'show' | 'shown' | 'hide' | 'hidden' | 'disposed'>((subscriber) => {
    const show = (event: Event): void => {
      // Um show CANCELADO não notifica 'show': a transição não começou.
      if (event.defaultPrevented) return;
      subscriber.next('show');
    };
    const shown = (): void => subscriber.next('shown');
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
    // A destruição é NOTIFICADA como fase 'disposed' ANTES de completar:
    // quem destrói o modal coordena a finalização segura da instância
    // (disposeModalSafely) nesta fase.
    const destroyed = (): void => {
      subscriber.next('disposed');
      subscriber.complete();
    };

    element.addEventListener('show.bs.modal', show);
    element.addEventListener('shown.bs.modal', shown);
    element.addEventListener('hide.bs.modal', hide);
    element.addEventListener('hidden.bs.modal', hidden);
    element.addEventListener('disposed', destroyed);

    return () => {
      element.removeEventListener('show.bs.modal', show);
      element.removeEventListener('shown.bs.modal', shown);
      element.removeEventListener('hide.bs.modal', hide);
      element.removeEventListener('hidden.bs.modal', hidden);
      element.removeEventListener('disposed', destroyed);
    };
  });
}

/**
 * Finaliza SEGURAMENTE a instância Bootstrap durante a destruição do
 * componente Angular, respeitando a fase real do ciclo de vida:
 *
 * - `hidden`: a instância já está fechada — dispose direto e notificação
 *   `disposed` (nenhuma limpeza adicional do body é necessária: o próprio
 *   Bootstrap já restaurou backdrop/rolagem no hidden).
 * - `shown`: o modal está aberto — fecha de forma AUTORIZADA e espera o
 *   `hidden.bs.modal` para dispose e remoção do elemento (o ciclo completo
 *   de fechamento é quem limpa os recursos do body; limpar na destruição
 *   interferiria em outros modais).
 * - `opening`: uma abertura assíncrona está em andamento — o hide() do
 *   Bootstrap seria IGNORADO enquanto a transição não termina; espera o
 *   `shown.bs.modal` para solicitar o fechamento autorizado.
 * - `closing`: o fechamento já está em andamento — apenas aguarda o
 *   `hidden.bs.modal` antes de descartar a instância.
 *
 * Os listeners de finalização NÃO são vinculados ao DestroyRef do
 * componente: precisam sobreviver à destruição Angular (o finalize roda
 * quando o Bootstrap termina a transição, depois do ngOnDestroy). O
 * fechamento durante o teardown é AUTORIZADO (a marca dispensa o bloqueio
 * de operações pendentes, mesmo com pending ainda ativo no elemento).
 *
 * A fila de aberturas é RETIDA (`holdModalQueue`) até a finalização real:
 * nem um timer de recuperação nem a desconexão do elemento liberam
 * prematuramente um teardown controlado — o drain só reavalia quando a
 * retenção é liberada no finalize.
 */
export function disposeModalSafely(
  element: HTMLElement,
  instance: BootstrapModalLike | null,
  phase: ModalPhase,
): void {
  if (!instance) {
    dispatchModalDisposed(element);
    return;
  }

  if (phase === 'hidden') {
    instance.dispose();
    dispatchModalDisposed(element);
    return;
  }

  const releaseQueue = holdModalQueue();

  // Guarda de finalização única: eventos de finalização de um teardown já
  // FINALIZADO nunca são reprocessados — um novo fechamento iniciado no
  // elemento depois do finalize não é tratado por este teardown.
  let finalized = false;

  const hide = (): void => {
    // Teardown já finalizado: não inicia novo fechamento.
    if (finalized) return;

    markAuthorizedClose(element);

    try {
      instance.hide();
    } finally {
      consumeAuthorizedClose(element);
    }
  };

  const finalize = (): void => {
    if (finalized) return;

    finalized = true;

    try {
      instance.dispose();

      // O Bootstrap pode recolocar um modal no body
      // enquanto termina uma abertura assíncrona.
      // Remover esse elemento após sua finalização.
      element.remove();
    } finally {
      // Cleanup do elemento (listeners do finalize e retenção da fila):
      // ANTES da notificação — um listener do componente sobrevivente
      // (ex.: serial de fechamento de outro modal) nunca é acionado por
      // um teardown já finalizado.
      element.removeEventListener('hidden.bs.modal', finalize);
      element.removeEventListener('shown.bs.modal', hide);

      dispatchModalDisposed(element);
      releaseQueue();
    }
  };

  // Listeners de finalização SEM `once`: a remoção é explícita e completa
  // no finalize (cleanup total do elemento, inclusive no caminho de
  // exceção do dispose). `once` não é confiável como único mecanismo de
  // cleanup.
  element.addEventListener('hidden.bs.modal', finalize);

  switch (phase) {
    case 'opening':
      // Abertura assíncrona em andamento: hide() seria ignorado pelo
      // Bootstrap até a transição terminar — fecha no shown.
      element.addEventListener('shown.bs.modal', hide);
      break;

    case 'shown':
      // Modal aberto: fecha agora (autorizado) e finaliza no hidden.
      hide();
      break;

    case 'closing':
      // A transição já está em andamento: aguarda o hidden do ciclo em
      // curso. Um hidden bs posterior (ex.: um novo fechamento iniciado
      // no elemento após o finalize) não reprocessa este teardown.
      element.addEventListener(
        'hidden.bs.modal',
        () => {
          if (finalized) return;
          finalize();
        },
        { once: true },
      );
      break;
  }
}

/** Dispara o evento nativo `disposed` no elemento do modal. */
export function dispatchModalDisposed(element: HTMLElement): void {
  element.dispatchEvent(new CustomEvent('disposed'));
}