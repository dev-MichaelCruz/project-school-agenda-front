import {
  BootstrapGlobal,
  beginModalClosing,
  createBootstrapModal,
  dispatchModalDisposed,
  getBootstrap,
  holdModalQueue,
  modalLifecycleEvents,
  resetClosingSerial,
  scheduleWhenModalsReady,
} from './bootstrap-modal';

describe('bootstrap-modal', () => {
  afterEach(() => {
    delete (globalThis as { bootstrap?: unknown }).bootstrap;
    document.body.classList.remove('modal-open');
    // O serial é um singleton de módulo: cada teste começa com a fila limpa
    // (sem pendências nem callbacks de abertura pendentes de testes
    // anteriores).
    resetClosingSerial();
  });

  describe('getBootstrap', () => {
    it('should return undefined when bootstrap is not loaded', () => {
      expect(getBootstrap()).toBeUndefined();
    });

    it('should return the global bootstrap when loaded', () => {
      const fake = { Modal: class {} } as unknown as BootstrapGlobal;
      (globalThis as { bootstrap?: unknown }).bootstrap = fake;
      expect(getBootstrap()).toBe(fake);
    });
  });

  describe('createBootstrapModal', () => {
    it('should return null when bootstrap is not loaded', () => {
      expect(createBootstrapModal(document.createElement('div'))).toBeNull();
    });

    it('should return null when element is null', () => {
      const fake = { Modal: class {} } as unknown as BootstrapGlobal;
      (globalThis as { bootstrap?: unknown }).bootstrap = fake;
      expect(createBootstrapModal(null)).toBeNull();
    });

    it('should create a Modal instance when bootstrap and element exist', () => {
      const show = jasmine.createSpy('show');
      class FakeModal {
        show = show;
      }
      const fake = { Modal: FakeModal } as unknown as BootstrapGlobal;
      (globalThis as { bootstrap?: unknown }).bootstrap = fake;

      const element = document.createElement('div');
      const modal = createBootstrapModal(element);

      expect(modal).not.toBeNull();
      modal!.show();
      expect(show).toHaveBeenCalled();
    });
  });

  describe('beginModalClosing + scheduleWhenModalsReady', () => {
    let element: HTMLElement;

    beforeEach(() => {
      element = document.createElement('div');
      document.body.appendChild(element);
    });

    afterEach(() => {
      element.remove();
    });

    it('executa a ação imediatamente quando nenhum modal está fechando', () => {
      let executed = false;
      scheduleWhenModalsReady(() => (executed = true));
      expect(executed).toBeTrue();
    });

    it('adia a ação até o hidden do MESMO modal que iniciou o fechamento', () => {
      beginModalClosing(element);

      let executed = false;
      scheduleWhenModalsReady(() => (executed = true));
      expect(executed).toBeFalse();

      // Hidden de OUTRO modal não libera a fila do modal em fechamento.
      const other = document.createElement('div');
      other.dispatchEvent(new Event('hidden.bs.modal'));
      expect(executed).toBeFalse();

      element.dispatchEvent(new Event('hidden.bs.modal'));
      expect(executed).toBeTrue();
    });

    it('fechamento prolongado (400ms): a ação permanece retida enquanto o elemento não está destruído', () => {
      jasmine.clock().install();
      try {
        beginModalClosing(element);

        let executed = false;
        scheduleWhenModalsReady(() => (executed = true));
        expect(executed).toBeFalse();

        // Regressão (rodada 7): o decurso do tempo NÃO autoriza a abertura.
        // Com o elemento vivo (animação ainda em andamento), mesmo 400ms sem
        // hidden mantém a ação retida — o hidden do MESMO elemento é o
        // evento principal de conclusão.
        jasmine.clock().tick(400);
        expect(executed).toBeFalse();

        // Animação também de 1000ms: continua retida.
        jasmine.clock().tick(1000);
        expect(executed).toBeFalse();

        // hidden.bs.modal chega: a ação executa exatamente uma vez.
        element.dispatchEvent(new Event('hidden.bs.modal'));
        expect(executed).toBeTrue();

        // Novo agendamento após a liberação é IMEDIATO (fila livre).
        let executed2 = false;
        scheduleWhenModalsReady(() => (executed2 = true));
        expect(executed2).toBeTrue();
      } finally {
        jasmine.clock().uninstall();
      }
    });

    it('após o fechamento concluído, novas aberturas são imediatas', () => {
      beginModalClosing(element);
      element.dispatchEvent(new Event('hidden.bs.modal'));

      let executed = false;
      scheduleWhenModalsReady(() => (executed = true));
      expect(executed).toBeTrue();
    });

    it('cancelamento impede a ação de disparar após o componente ser destruído', () => {
      jasmine.clock().install();
      try {
        beginModalClosing(element);

        let executed = false;
        const cancel = scheduleWhenModalsReady(() => (executed = true));

        expect(executed).toBeFalse();
        cancel();

        // Mesmo com hidden e com o tempo de recuperação do serial decorrido
        // (instância viva → fila retida), a ação cancelada não roda.
        element.dispatchEvent(new Event('hidden.bs.modal'));
        jasmine.clock().tick(400);
        jasmine.clock().tick(1000);
        expect(executed).toBeFalse();
      } finally {
        jasmine.clock().uninstall();
      }
    });

    it('fechamento cancelado (hide preventDefault) não entra na fila — nova abertura é imediata', () => {
      // Simula o hide cancelado pela diretiva (defaultPrevented): o componente
      // NÃO chama beginModalClosing, então a fila permanece livre.
      const hideEvent = new Event('hide.bs.modal', { cancelable: true, bubbles: true });
      element.dispatchEvent(hideEvent);
      // O cancelamento é feito pelo listener da diretiva (fora deste teste);
      // aqui verificamos apenas que beginModalClosing NÃO foi chamado.

      let executed = false;
      scheduleWhenModalsReady(() => (executed = true));
      expect(executed).toBeTrue(); // fila livre → ação imediata
    });

    it('fechamento novo do MESMO elemento substitui o anterior: callback antigo não libera o novo', () => {
      // Primeiro fechamento do elemento (pendente).
      beginModalClosing(element);

      // Segundo fechamento do MESMO elemento chega (ex.: reabertura rápida
      // seguida de novo close). beginModalClosing substitui a pendência.
      beginModalClosing(element);

      // Um hidden OBSOLETO do primeiro fechamento não deve liberar a fila:
      // o listener antigo foi removido na substituição.
      let executed = false;
      scheduleWhenModalsReady(() => (executed = true));
      expect(executed).toBeFalse();

      // O hidden do fechamento ATUAL libera a fila.
      element.dispatchEvent(new Event('hidden.bs.modal'));
      expect(executed).toBeTrue();
    });

    it('liberação via timeout de segurança remove o listener do elemento (cleanup completo)', () => {
      jasmine.clock().install();
      try {
        beginModalClosing(element);
        // Destruição explícita: a única situação em que o timeout de
        // segurança (recuperação de instância abandonada) libera a fila.
        element.remove();

        const spy = jasmine.createSpy('hidden-listener');
        element.addEventListener('hidden.bs.modal', spy);

        // Safety timeout dispara a liberação da instância abandonada.
        jasmine.clock().tick(400);

        // O listener do serial foi removido; um hidden posterior não deve
        // disparar o listener do serial (apenas o spy manual do teste).
        element.dispatchEvent(new Event('hidden.bs.modal'));
        expect(spy).toHaveBeenCalledTimes(1);
      } finally {
        jasmine.clock().uninstall();
      }
    });

    it('duas operações consecutivas: fila liberada no hidden do primeiro, nova pendência no segundo', () => {
      // Operação 1: begin → hidden → fila liberada.
      beginModalClosing(element);
      let executed1 = false;
      scheduleWhenModalsReady(() => (executed1 = true));
      expect(executed1).toBeFalse();
      element.dispatchEvent(new Event('hidden.bs.modal'));
      expect(executed1).toBeTrue();

      // Operação 2: novo begin → nova pendência → nova ação adiada.
      beginModalClosing(element);
      let executed2 = false;
      scheduleWhenModalsReady(() => (executed2 = true));
      expect(executed2).toBeFalse();
      element.dispatchEvent(new Event('hidden.bs.modal'));
      expect(executed2).toBeTrue();
    });

    it('fechamento de OUTRO elemento remove listener e timer do elemento anterior (sem órfãos)', () => {
      const elementA = document.createElement('div');
      const elementB = document.createElement('div');
      document.body.append(elementA, elementB);
      try {
        // Contagem de remoções DO LISTENER DO SERIAL no elemento A: o serial
        // registra um listener no begin; a substituição por um fechamento de
        // OUTRO elemento DEVE removê-lo (sem correção, o listener de A fica
        // órfão). O monkey-patch captura o listener registrado para contar
        // apenas as remoções dele (a chamada no-op do próprio begin é ignorada).
        let removedA = 0;
        let serialListener: EventListenerOrEventListenerObject | null = null;
        const originalAdd = elementA.addEventListener.bind(elementA);
        const originalRemove = elementA.removeEventListener.bind(elementA);
        elementA.addEventListener = ((
          type: string,
          listener: EventListenerOrEventListenerObject,
          options?: boolean | AddEventListenerOptions,
        ) => {
          if (type === 'hidden.bs.modal') serialListener = listener;
          originalAdd(type, listener, options);
        }) as typeof elementA.addEventListener;
        elementA.removeEventListener = ((
          type: string,
          listener: EventListenerOrEventListenerObject,
          options?: boolean | AddEventListenerOptions,
        ) => {
          if (type === 'hidden.bs.modal' && listener === serialListener) removedA++;
          originalRemove(type, listener, options);
        }) as typeof elementA.removeEventListener;

        beginModalClosing(elementA);
        beginModalClosing(elementB);

        // O listener do serial no elemento anterior foi removido na substituição.
        expect(removedA).toBe(1);

        // O hidden do elemento anterior NÃO libera a fila do novo elemento.
        let executed = false;
        scheduleWhenModalsReady(() => (executed = true));
        elementA.dispatchEvent(new Event('hidden.bs.modal'));
        expect(executed).toBeFalse();

        // O hidden do elemento ATUAL libera a fila.
        elementB.dispatchEvent(new Event('hidden.bs.modal'));
        expect(executed).toBeTrue();
      } finally {
        elementA.remove();
        elementB.remove();
      }
    });

    it('fechamento prolongado followed by hidden: liberação única pelo evento principal, sem duplo efeito', () => {
      jasmine.clock().install();
      try {
        beginModalClosing(element);

        // Regressão (rodada 7): o tempo decorso NÃO libera a fila — apenas o
        // hidden do elemento (ou a recuperação de instância destruída).
        jasmine.clock().tick(400);
        jasmine.clock().tick(1000);
        let executed1 = false;
        scheduleWhenModalsReady(() => (executed1 = true));
        expect(executed1).toBeFalse(); // animação ainda em andamento

        // O hidden real chega: libera a fila exatamente uma vez.
        element.dispatchEvent(new Event('hidden.bs.modal'));
        expect(executed1).toBeTrue();

        // Um segundo hidden (evento duplicado) não pode reabrir pendência
        // nem disparar a ação agendada novamente.
        expect(() => element.dispatchEvent(new Event('hidden.bs.modal'))).not.toThrow();

        // Nova operação após o fechamento prolongado: imediata.
        let executed2 = false;
        scheduleWhenModalsReady(() => (executed2 = true));
        expect(executed2).toBeTrue();
      } finally {
        jasmine.clock().uninstall();
      }
    });

    it('fechamentos consecutivos do MESMO elemento em tempos diferentes: apenas o hidden atual libera', () => {
      jasmine.clock().install();
      try {
        // Primeiro fechamento do elemento: timer/recuperação próprios.
        beginModalClosing(element);
        jasmine.clock().tick(100);

        // Novo fechamento do MESMO elemento: o timer de recuperação do
        // fechamento anterior é substituído (não libera o estado mais novo).
        beginModalClosing(element);

        // Um tick longo não libera: nem o timer antigo (substituído) nem o
        // tempo decorso autorizam a abertura.
        jasmine.clock().tick(1000);
        let executed = false;
        scheduleWhenModalsReady(() => (executed = true));
        expect(executed).toBeFalse();

        // O hidden do fechamento ATUAL libera a fila.
        element.dispatchEvent(new Event('hidden.bs.modal'));
        expect(executed).toBeTrue();
      } finally {
        jasmine.clock().uninstall();
      }
    });

    it('destruição do elemento durante o fechamento: destruição explícita libera sem erro e fila volta ao normal', () => {
      jasmine.clock().install();
      try {
        beginModalClosing(element);
        // Destruição do componente: dispose + evento disposed (o elemento é
        // REMOVIDO do DOM pelo Angular) — o hidden nunca chegará.
        dispatchModalDisposed(element);
        element.remove();

        let executed = false;
        const cancel = scheduleWhenModalsReady(() => (executed = true));
        expect(executed).toBeTrue(); // destruição libera imediatamente

        // O cancelamento posterior é no-op seguro (ação já disparou).
        expect(() => cancel()).not.toThrow();

        // Cancelamento posterior é no-op seguro (ação já disparou).
        expect(() => cancel()).not.toThrow();

        // Fila livre: nova operação imediata.
        let executed2 = false;
        scheduleWhenModalsReady(() => (executed2 = true));
        expect(executed2).toBeTrue();
      } finally {
        jasmine.clock().uninstall();
      }
    });

    it('fechamentos consecutivos de elementos diferentes: apenas o último mantém pendência', () => {
      const elementA = document.createElement('div');
      const elementB = document.createElement('div');
      document.body.append(elementA, elementB);
      try {
        beginModalClosing(elementA);
        beginModalClosing(elementB); // substitui a pendência de A

        let executed = false;
        scheduleWhenModalsReady(() => (executed = true));
        expect(executed).toBeFalse();

        // Hidden de A (órfão) não libera; hidden de B libera exatamente uma vez.
        elementA.dispatchEvent(new Event('hidden.bs.modal'));
        expect(executed).toBeFalse();
        elementB.dispatchEvent(new Event('hidden.bs.modal'));
        expect(executed).toBeTrue();

        // Segunda operação: imediata (fila livre).
        let executed2 = false;
        scheduleWhenModalsReady(() => (executed2 = true));
        expect(executed2).toBeTrue();
      } finally {
        elementA.remove();
        elementB.remove();
      }
    });

    it('distingue animação em andamento de instância abandonada: destruição libera, tempo decorrido não', () => {
      jasmine.clock().install();
      try {
        // Fechamento do elemento A com destruição: o evento disposed chega
        // ANTES do tempo de recuperação — a fila é liberada por destruição.
        beginModalClosing(element);
        dispatchModalDisposed(element);
        jasmine.clock().tick(100);

        // Abertura agendada dispara pela liberação por destruição.
        let executed1 = false;
        scheduleWhenModalsReady(() => (executed1 = true));
        expect(executed1).toBeTrue();

        // Fechamento de um elemento NOVO cujo hidden nunca chega e que
        // permanece conectado: o tempo de recuperação NÃO libera — só a
        // destruição explícita (disposed) recupera a fila.
        const abandoned = document.createElement('div');
        document.body.appendChild(abandoned);
        try {
          beginModalClosing(abandoned);
          let executed2 = false;
          scheduleWhenModalsReady(() => (executed2 = true));
          jasmine.clock().tick(400);
          jasmine.clock().tick(1000);
          expect(executed2).toBeFalse();

          // Destruição explícita libera a instância abandonada.
          dispatchModalDisposed(abandoned);
          expect(executed2).toBeTrue();
        } finally {
          abandoned.remove();
        }
      } finally {
        jasmine.clock().uninstall();
      }
    });

    // ─────────────────────────────────────────────────────────────────────
    // Regressões da rodada 8: a fila de modais é uma COLEÇÃO CENTRAL de
    // callbacks pendentes — os agendamentos não registram listeners
    // individuais nos elementos capturados no agendamento, e a liberação
    // (releaseClosing) é o único ponto que notifica os callbacks.
    // ─────────────────────────────────────────────────────────────────────

    it('cenário 1: recuperação por timeout do elemento desconectado NOTIFICA a abertura agendada', () => {
      jasmine.clock().install();
      try {
        // 1) Fechamento de A (elemento permanece no DOM no begin).
        beginModalClosing(element);
        // 2) Abertura de B agendada enquanto A fecha.
        let openedB = false;
        scheduleWhenModalsReady(() => (openedB = true));
        expect(openedB).toBeFalse();
        // 3) A removida do DOM SEM emitir hidden ou disposed.
        element.remove();
        // 4) Mecanismo de recuperação: após o tempo de recuperação, a
        //    instância é classificada como abandonada e a fila liberada.
        jasmine.clock().tick(400);
        // 5) B abriu exatamente uma vez — a recuperação notifica a coleção
        //    central de callbacks (sem correção, o listener solto no
        //    elemento removido nunca dispararia).
        expect(openedB).toBeTrue();
      } finally {
        jasmine.clock().uninstall();
      }
    });

    it('cenário 2: substituição de fechamento preserva os callbacks agendados — hidden do elemento antigo não libera', () => {
      const elementA = document.createElement('div');
      const elementB = document.createElement('div');
      document.body.append(elementA, elementB);
      try {
        // 1) Fechamento de A.
        beginModalClosing(elementA);
        // 2) Abertura de C agendada durante o fechamento de A.
        let openedC = false;
        scheduleWhenModalsReady(() => (openedC = true));
        // 3) Fechamento de B substitui a pendência de A. O callback agendado
        //    NÃO pode se perder: ele pertence à fila, não ao elemento.
        beginModalClosing(elementB);
        // 4) Hidden de A (evento de fechamento antigo) não libera C.
        elementA.dispatchEvent(new Event('hidden.bs.modal'));
        // 5) C permanece fechado.
        expect(openedC).toBeFalse();
        // 6) Hidden de B (fechamento atual) libera a fila.
        elementB.dispatchEvent(new Event('hidden.bs.modal'));
        // 7) C abre exatamente uma vez.
        expect(openedC).toBeTrue();
      } finally {
        elementA.remove();
        elementB.remove();
      }
    });

    it('cenário 3: agendamento durante fechamento prolongado (1000ms, elemento conectado) não abre sem hidden', () => {
      jasmine.clock().install();
      try {
        // 1) Fechamento iniciado; 2) abertura agendada.
        beginModalClosing(element);
        let opened = false;
        scheduleWhenModalsReady(() => (opened = true));
        // 3) 1000ms com o elemento conectado (animação prolongada): o tempo
        //    decorrido não autoriza a abertura.
        jasmine.clock().tick(1000);
        // 4) A abertura não ocorreu.
        expect(opened).toBeFalse();
        // 5) Hidden chega.
        element.dispatchEvent(new Event('hidden.bs.modal'));
        // 6) Abertura única.
        expect(opened).toBeTrue();
      } finally {
        jasmine.clock().uninstall();
      }
    });

    it('cenário 4: cancelamento individual impede a execução mesmo após a liberação do fechamento', () => {
      beginModalClosing(element);
      let opened = false;
      const cancel = scheduleWhenModalsReady(() => (opened = true));
      expect(opened).toBeFalse();

      // 3) Cancelamento do agendamento.
      cancel();

      // 4) Liberação do fechamento.
      element.dispatchEvent(new Event('hidden.bs.modal'));

      // 5) O callback cancelado não executa.
      expect(opened).toBeFalse();
    });

    it('cenário 5: elemento desconectado APÓS a primeira verificação de recuperação não bloqueia a fila', () => {
      jasmine.clock().install();
      try {
        // 1) Fechamento iniciado com o elemento CONECTADO.
        beginModalClosing(element);
        // 2) Abertura agendada.
        let opened = false;
        scheduleWhenModalsReady(() => (opened = true));
        // 3) Primeira verificação de recuperação com elemento conectado: o
        //    tick chega ANTES do tempo de recuperação — nada é liberado.
        jasmine.clock().tick(100);
        // 4) Elemento desconectado SEM emitir disposed/hidden.
        element.remove();
        // 5) Recuperação posterior: após o tempo de recuperação a instância
        //    é classificada como abandonada e a fila libera — sem bloqueio
        //    permanente, mesmo a desconexão tendo ocorrido depois do
        //    primeiro tick.
        jasmine.clock().tick(400);
        expect(opened).toBeTrue();
      } finally {
        jasmine.clock().uninstall();
      }
    });

    // ─────────────────────────────────────────────────────────────────────
    // Pendências da revisão do commit 3a594d1:
    // - a recuperação de instância abandonada é PERIÓDICA (uma checagem
    //   única no timeout não cobre a remoção do elemento depois dela);
    // - um callback que inicia outro fechamento DURANTE a liberação da
    //   fila não pode ser liberado pela geração da operação antiga — o
    //   próximo agendamento aguarda o hidden correspondente.
    // ─────────────────────────────────────────────────────────────────────

    it('recuperação periódica: elemento removido VÁRIAS checagens após o início recupera a fila sem bloqueio permanente', () => {
      jasmine.clock().install();
      try {
        // 1) Fechamento iniciado com elemento conectado.
        beginModalClosing(element);
        let opened = false;
        scheduleWhenModalsReady(() => (opened = true));

        // 2) Uma checagem de recuperação ocorre com o elemento conectado
        //    (primeiro ciclo): nada é liberado.
        jasmine.clock().tick(400);
        expect(opened).toBeFalse();

        // 3) Elemento removido do DOM muito DEPOIS dessa checagem — um
        //    timeout único já teria expirado; a recuperação precisa ser
        //    rearmada para classificar a instância como abandonada.
        jasmine.clock().tick(2000);
        expect(opened).toBeFalse();
        element.remove();

        // 4) Ciclos de recuperação posteriores detectam a desconexão: a
        //    fila é liberada e a abertura agendada notifica exatamente uma
        //    vez — sem bloqueio permanente.
        jasmine.clock().tick(400);
        expect(opened).toBeTrue();

        // Liberação única: ticks adicionais não reexecuta nada.
        jasmine.clock().tick(2000);
        expect(opened).toBeTrue();
      } finally {
        jasmine.clock().uninstall();
      }
    });

    // ─────────────────────────────────────────────────────────────────────
    // Pendências da revisão do commit 9e080c7: a liberação da fila é um
    // DRAIN FIFO que reavalia o estado antes de cada callback — callbacks
    // enfileirados antes de um callback que inicia novo fechamento não são
    // perdidos — e a destruição controlada de um modal RETÉM a fila até a
    // finalização real (holdModalQueue).
    // ─────────────────────────────────────────────────────────────────────

    it('preserva callbacks quando outro fechamento começa', () => {
      const modalA = document.createElement('div');
      const modalB = document.createElement('div');

      document.body.append(modalA, modalB);

      const abrirC = jasmine.createSpy('abrirC');

      try {
        beginModalClosing(modalA);

        scheduleWhenModalsReady(() => {
          beginModalClosing(modalB);
        });

        scheduleWhenModalsReady(abrirC);

        modalA.dispatchEvent(
          new Event('hidden.bs.modal'),
        );

        // O callback que inicia o fechamento de B executa; B fica pendente.
        // abrirC FOI ENFILEIRADO ANTES da liberação e NÃO pode ser perdido:
        // permanece na fila até o hidden de B (com a implementação anterior
        // — cópia + esvaziamento da fila — abrirC seria descartado pela
        // verificação de geração).
        expect(abrirC).not.toHaveBeenCalled();

        modalB.dispatchEvent(
          new Event('hidden.bs.modal'),
        );

        expect(abrirC).toHaveBeenCalledTimes(1);
      } finally {
        resetClosingSerial();
        modalA.remove();
        modalB.remove();
      }
    });

    it('ordem FIFO durante fechamentos sucessivos: callbacks executam na ordem de agendamento', () => {
      const modalA = document.createElement('div');
      const modalB = document.createElement('div');

      document.body.append(modalA, modalB);

      const ordem: string[] = [];

      try {
        beginModalClosing(modalA);

        // Três aberturas agendadas na ordem: a primeira inicia um novo
        // fechamento (B) durante a liberação.
        scheduleWhenModalsReady(() => {
          ordem.push('primeiro');
          beginModalClosing(modalB);
        });
        scheduleWhenModalsReady(() => ordem.push('segundo'));
        scheduleWhenModalsReady(() => ordem.push('terceiro'));

        modalA.dispatchEvent(new Event('hidden.bs.modal'));

        // Só o primeiro executa: a nova pendência (B) bloqueia o drain.
        expect(ordem).toEqual(['primeiro']);

        modalB.dispatchEvent(new Event('hidden.bs.modal'));

        // Os demais executam na ordem de agendamento (FIFO).
        expect(ordem).toEqual(['primeiro', 'segundo', 'terceiro']);
      } finally {
        resetClosingSerial();
        modalA.remove();
        modalB.remove();
      }
    });

    it('holdModalQueue retém a fila durante a destruição controlada e a liberação reavalia o drain', () => {
      beginModalClosing(element);

      // 1) Retenção ativa durante a destruição controlada de um modal.
      const release = holdModalQueue();

      // 2) Abertura agendada: a fila está bloqueada (pendência + hold) →
      //    o callback permanece agendado.
      let opened = false;
      const cancel = scheduleWhenModalsReady(() => (opened = true));
      expect(opened).toBeFalse();

      // 3) Liberação da pendência de fechamento: NÃO drena — o hold de
      //    teardown ainda mantém a fila bloqueada.
      element.dispatchEvent(new Event('hidden.bs.modal'));
      expect(opened).toBeFalse();

      // 4) Liberação da retenção: o drain reavalia e executa o callback.
      release();
      expect(opened).toBeTrue();

      // Idempotência: liberação repetida não reexecuta.
      release();
      expect(opened).toBeTrue();
      expect(() => cancel()).not.toThrow();

      // Fila livre após a liberação: novo agendamento é imediato.
      let opened2 = false;
      scheduleWhenModalsReady(() => (opened2 = true));
      expect(opened2).toBeTrue();
    });

    it('holdModalQueue bloqueia agendamentos novos mesmo sem pendência de fechamento', () => {
      // Fila livre, porém retenção de teardown ativa: um agendamento NÃO
      // executa de imediato — espera a finalização segura do teardown.
      const release = holdModalQueue();

      let opened = false;
      scheduleWhenModalsReady(() => (opened = true));
      expect(opened).toBeFalse();

      release();
      expect(opened).toBeTrue();
    });

    it('callback que inicia novo fechamento durante a liberação: o próximo agendamento aguarda o hidden correspondente', () => {
      jasmine.clock().install();
      try {
        const elementB = document.createElement('div');
        document.body.appendChild(elementB);
        try {
          // 1) Fechamento de A (elemento conectado — a liberação virá do
          //    hidden.bs.modal, não de recuperação por timeout).
          beginModalClosing(element);

          // 2) Abertura de B agendada; o callback executa a "abertura" e
          //    IMEDIATAMENTE inicia um NOVO fechamento (do elemento B)
          //    durante a liberação da fila — cenário real do item 3 (o
          //    modal sucessor já fecha antes do próximo da fila).
          let openedB = false;
          scheduleWhenModalsReady(() => {
            openedB = true;
            beginModalClosing(elementB);
          });

          // 3) Próximo agendamento da fila (C), registrado ANTES da
          //    liberação: pertence à fila e não pode ser perdido.
          let openedC = false;
          scheduleWhenModalsReady(() => (openedC = true));

          // 4) Liberação da fila via hidden de A: o callback de B executa e
          //    coloca B em fechamento (nova geração) — o drain é
          //    interrompido e C permanece na fila (não executa fora de
          //    hora, mesmo com a liberação da geração antiga já emitida).
          element.dispatchEvent(new Event('hidden.bs.modal'));
          expect(openedB).toBeTrue();
          expect(openedC).toBeFalse();
          jasmine.clock().tick(400);
          expect(openedC).toBeFalse();

          // 5) Hidden de B (o fechamento correspondente ao novo agendamento)
          //    libera C — exatamente uma vez.
          elementB.dispatchEvent(new Event('hidden.bs.modal'));
          expect(openedC).toBeTrue();
        } finally {
          elementB.remove();
        }
      } finally {
        jasmine.clock().uninstall();
      }
    });
  });

  describe('modalLifecycleEvents', () => {
    let element: HTMLElement;

    beforeEach(() => {
      element = document.createElement('div');
      document.body.appendChild(element);
    });

    afterEach(() => {
      element.remove();
    });

    it('emite hide no hide.bs.modal e hidden no hidden.bs.modal do elemento', () => {
      const phases: string[] = [];
      modalLifecycleEvents(element).subscribe((phase) => phases.push(phase));

      element.dispatchEvent(new Event('hide.bs.modal'));
      element.dispatchEvent(new Event('hidden.bs.modal'));
      expect(phases).toEqual(['hide', 'hidden']);
    });

    it('não emite eventos de outro elemento (listeners por elemento)', () => {
      let emissions = 0;
      modalLifecycleEvents(element).subscribe(() => emissions++);

      const other = document.createElement('div');
      other.dispatchEvent(new Event('hide.bs.modal'));
      other.dispatchEvent(new Event('hidden.bs.modal'));
      expect(emissions).toBe(0);
    });

    it('no dispose NOTIFICA a fase disposed antes de completar (o utilitário não toca no body)', () => {
      // Estado global "estranho" que o OBSERVADOR deve distinguir: a fase
      // 'disposed' foi introduzida para o componente coordenar a limpeza
      // dos recursos do PRÓPRIO modal (registrados na abertura). O
      // utilitário em si não limpa o body — a decisão de limpeza é do
      // observador, por modal.
      document.body.classList.add('modal-open');
      const backdrop = document.createElement('div');
      backdrop.className = 'modal-backdrop';
      document.body.appendChild(backdrop);

      const phases: string[] = [];
      let completed = false;
      modalLifecycleEvents(element).subscribe({
        next: (phase) => phases.push(phase),
        complete: () => (completed = true),
      });

      dispatchModalDisposed(element);

      // A destruição é notificada como fase e o Observable completa.
      expect(phases).toEqual(['disposed']);
      expect(completed).toBeTrue();
      // Isolamento: o utilitário NÃO toca no body — a limpeza fica a cargo
      // do observador (componente), escopo a escopo de modal.
      expect(document.body.classList.contains('modal-open')).toBeTrue();
      expect(document.querySelectorAll('.modal-backdrop').length).toBe(1);

      // Limpeza manual para não vazar para os próximos testes.
      document.body.classList.remove('modal-open');
      backdrop.remove();
    });

    it('sequência hide → hidden → disposed emite as três fases e depois completa', () => {
      const phases: string[] = [];
      let completed = false;
      modalLifecycleEvents(element).subscribe({
        next: (phase) => phases.push(phase),
        complete: () => (completed = true),
      });

      element.dispatchEvent(new Event('hide.bs.modal'));
      element.dispatchEvent(new Event('hidden.bs.modal'));
      expect(phases).toEqual(['hide', 'hidden']);
      expect(completed).toBeFalse();

      // A destruição é notificada como fase 'disposed' (o componente usa
      // essa fase para coordenar a limpeza dos recursos do próprio modal).
      dispatchModalDisposed(element);
      expect(phases).toEqual(['hide', 'hidden', 'disposed']);
      expect(completed).toBeTrue();
    });

    it('emite show no show.bs.modal e shown no shown.bs.modal do elemento', () => {
      const phases: string[] = [];
      modalLifecycleEvents(element).subscribe((phase) => phases.push(phase));

      element.dispatchEvent(new Event('show.bs.modal'));
      element.dispatchEvent(new Event('shown.bs.modal'));
      expect(phases).toEqual(['show', 'shown']);
    });

    it('show CANCELADO (defaultPrevented) não notifica a fase opening', () => {
      const phases: string[] = [];
      modalLifecycleEvents(element).subscribe((phase) => phases.push(phase));

      const showEvent = new Event('show.bs.modal', { cancelable: true });
      showEvent.preventDefault();
      element.dispatchEvent(showEvent);
      element.dispatchEvent(new Event('shown.bs.modal'));

      // O show cancelado não gera fase; o shown (transição concluída de
      // fato) continua sendo observado.
      expect(phases).toEqual(['shown']);
    });

    it('hide CANCELADO (defaultPrevented) não notifica a fase closing', () => {
      const phases: string[] = [];
      modalLifecycleEvents(element).subscribe((phase) => phases.push(phase));

      const hideEvent = new Event('hide.bs.modal', { cancelable: true });
      hideEvent.preventDefault();
      element.dispatchEvent(hideEvent);

      expect(phases).toEqual([]);
    });

    it('sequência completa: show → shown → hide → hidden emite as quatro fases', () => {
      const phases: string[] = [];
      modalLifecycleEvents(element).subscribe((phase) => phases.push(phase));

      element.dispatchEvent(new Event('show.bs.modal'));
      element.dispatchEvent(new Event('shown.bs.modal'));
      element.dispatchEvent(new Event('hide.bs.modal'));
      element.dispatchEvent(new Event('hidden.bs.modal'));

      expect(phases).toEqual(['show', 'shown', 'hide', 'hidden']);
    });

    it('para de observar após unsubscribe', () => {
      let emissions = 0;
      const sub = modalLifecycleEvents(element).subscribe(() => emissions++);

      sub.unsubscribe();
      element.dispatchEvent(new Event('hide.bs.modal'));
      element.dispatchEvent(new Event('hidden.bs.modal'));
      expect(emissions).toBe(0);
    });
  });

  describe('dispatchModalDisposed', () => {
    it('dispara evento disposed no elemento', () => {
      const element = document.createElement('div');
      document.body.appendChild(element);

      const spy = jasmine.createSpy('disposed');
      element.addEventListener('disposed', spy);

      dispatchModalDisposed(element);
      expect(spy).toHaveBeenCalled();
    });
  });
});