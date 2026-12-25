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
 * antigo nunca libera uma operação mais recente. A geração também é
 * capturada por cada callback agendado: se um callback inicia um NOVO
 * fechamento durante a liberação (nova geração), um release tardio da
 * geração antiga não o dispara.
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

  // Notificação da fila CENTRAL de aberturas: os callbacks são copiados
  // antes da execução (um callback agendado dentro de outro não reentra
  // nesta liberação) e executam uma única vez — sem listener individual
  // nos elementos, o callback não pode se perder em fechamentos
  // substituídos nem disparar duas vezes.
  const pending = closingSerial.pendingOpens;
  closingSerial.pendingOpens = [];
  for (const open of pending) open();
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
  // A decisão de liberação é CENTRALIZADA no serial de fechamento: este
  // agendamento apenas registra um callback na coleção central de aberturas
  // pendentes — sem listeners individuais nos elementos, sem timer próprio
  // e sem execução independente do `hidden.bs.modal` do elemento em
  // fechamento (o decurso do tempo não autoriza a abertura).
  if (!closingSerial.pending) {
    // Nenhum fechamento em andamento: executa já, mantendo o contrato
    // síncrono (o caller conta com show() imediato).
    action();
    return noop;
  }

  let cancelled = false;

  // Callback registrado na coleção CENTRAL: pertence à fila, não ao elemento
  // capturado no agendamento. Quando a liberação ocorre (hidden do elemento
  // atual, destruição ou recuperação de instância abandonada), TODOS os
  // callbacks pendentes são notificados — a substituição de um fechamento
  // não perde callbacks agendados e eventos de fechamentos antigos não os
  // disparam.
  //
  // A geração do fechamento em andamento é capturada no AGENDAMENTO: se o
  // callback inicia um NOVO fechamento durante a própria liberação (nova
  // geração de fechamento), um release tardio da geração ANTIGA não pode
  // dispará-lo de novo nem liberar a operação mais recente.
  const scheduledGeneration = closingSerial.generation;
  const onRelease = (): void => {
    if (cancelled) return;
    if (closingSerial.pending && closingSerial.generation !== scheduledGeneration) return;
    cancel();
    action();
  };
  closingSerial.pendingOpens.push(onRelease);

  const cancel = (): void => {
    if (cancelled) return;
    cancelled = true;
    // Remoção individual deste callback da coleção central (índice
    // verificado na remoção: outros callbacks podem ter sido adicionados
    // depois).
    const index = closingSerial.pendingOpens.indexOf(onRelease);
    if (index !== -1) closingSerial.pendingOpens.splice(index, 1);
  };

  return cancel;
}

/**
 * Converte os eventos de ciclo de vida `hide.bs.modal` e
 * `hidden.bs.modal` do elemento em um Observable para o componente
 * orquestrar show/hide sem sobrescrever listeners de outros handlers.
 *
 * Os listeners são POR ELEMENTO (sem listeners globais indiscriminados no
 * document): cada modal coordena apenas o próprio ciclo.
 *
 * A fase `disposed` é NOTIFICADA no evento `disposed` do elemento (antes de
 * completar o Observable): quem destrói o modal coordena a limpeza dos
 * recursos do próprio body — backdrop e bloqueio de rolagem criados pelo
 * Bootstrap para ESTE modal. O utilitário não limpa o body diretamente: uma
 * limpeza indiscriminada apagaria o estado de outros modais abertos.
 */
export function modalLifecycleEvents(
  element: HTMLElement,
): Observable<'hide' | 'hidden' | 'disposed'> {
  return new Observable<'hide' | 'hidden' | 'disposed'>((subscriber) => {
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
    // o componente coordena a limpeza dos recursos do body (backdrop e
    // bloqueio de rolagem) nesta fase — sem o evento, o dispose do
    // componente durante o fechamento deixaria o body com a rolagem
    // bloqueada.
    const destroyed = (): void => {
      subscriber.next('disposed');
      subscriber.complete();
    };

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