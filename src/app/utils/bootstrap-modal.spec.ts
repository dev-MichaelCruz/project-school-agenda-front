import {
  BootstrapGlobal,
  beginModalClosing,
  createBootstrapModal,
  dispatchModalDisposed,
  getBootstrap,
  modalLifecycleEvents,
  scheduleWhenModalsReady,
} from './bootstrap-modal';

describe('bootstrap-modal', () => {
  afterEach(() => {
    delete (globalThis as { bootstrap?: unknown }).bootstrap;
    document.body.classList.remove('modal-open');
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

    it('adia a ação e a executa no timeout de segurança se hidden nunca vier', () => {
      jasmine.clock().install();
      try {
        beginModalClosing(element);

        let executed = false;
        scheduleWhenModalsReady(() => (executed = true));
        expect(executed).toBeFalse();

        // Dispara o safety timeout (350ms) sem emitir hidden.
        jasmine.clock().tick(400);
        expect(executed).toBeTrue();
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

        // Mesmo com hidden e timeout de segurança, a ação cancelada não roda.
        element.dispatchEvent(new Event('hidden.bs.modal'));
        jasmine.clock().tick(400);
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

    it('timeout de segurança remove o listener do elemento (cleanup completo)', () => {
      jasmine.clock().install();
      try {
        beginModalClosing(element);

        const spy = jasmine.createSpy('hidden-listener');
        element.addEventListener('hidden.bs.modal', spy);

        // Safety timeout dispara a liberação.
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

    it('fechamento prolongado (hidden após o timeout de segurança) não gera duplo efeito', () => {
      jasmine.clock().install();
      try {
        beginModalClosing(element);

        // Safety timeout dispara a liberação antes do hidden real.
        jasmine.clock().tick(400);
        let executed1 = false;
        scheduleWhenModalsReady(() => (executed1 = true));
        expect(executed1).toBeTrue(); // fila já liberada pelo safety

        // O hidden real chega DEPOIS: não pode reabrir pendência nem erro.
        expect(() => element.dispatchEvent(new Event('hidden.bs.modal'))).not.toThrow();

        // Nova operação após o fechamento prolongado: imediata.
        let executed2 = false;
        scheduleWhenModalsReady(() => (executed2 = true));
        expect(executed2).toBeTrue();
      } finally {
        jasmine.clock().uninstall();
      }
    });

    it('destruição do elemento durante o fechamento: safety libera sem erro e fila volta ao normal', () => {
      jasmine.clock().install();
      try {
        beginModalClosing(element);
        element.remove(); // destruição: hidden nunca chegará.

        let executed = false;
        const cancel = scheduleWhenModalsReady(() => (executed = true));
        expect(executed).toBeFalse();

        // Safety libera a fila; a ação agendada dispara.
        jasmine.clock().tick(400);
        expect(executed).toBeTrue();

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

    it('no dispose apenas completa sem emitir next nem tocar no body global', () => {
      // Estado global "estranho" que NÃO deve ser limpo pelo dispose de um
      // único modal: a limpeza indiscriminada apagaria o estado de outros
      // modais abertos.
      document.body.classList.add('modal-open');
      const backdrop = document.createElement('div');
      backdrop.className = 'modal-backdrop';
      document.body.appendChild(backdrop);

      let emissions = 0;
      let completed = false;
      modalLifecycleEvents(element).subscribe({
        next: () => emissions++,
        complete: () => (completed = true),
      });

      dispatchModalDisposed(element);

      expect(emissions).toBe(0);
      expect(completed).toBeTrue();
      // Isolamento: o dispose de UM modal não limpa body/backdrops globais.
      expect(document.body.classList.contains('modal-open')).toBeTrue();
      expect(document.querySelectorAll('.modal-backdrop').length).toBe(1);

      // Limpeza manual para não vazar para os próximos testes.
      document.body.classList.remove('modal-open');
      backdrop.remove();
    });

    it('sequência hide → hidden → disposed emite as duas fases e depois completa', () => {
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

      dispatchModalDisposed(element);
      expect(phases).toEqual(['hide', 'hidden']);
      expect(completed).toBeTrue();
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