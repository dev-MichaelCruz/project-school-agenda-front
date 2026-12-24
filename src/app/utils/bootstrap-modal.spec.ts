import {
  BootstrapGlobal,
  beginModalClosing,
  createBootstrapModal,
  dispatchModalDisposed,
  getBootstrap,
  modalHiddenEvents,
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
    it('executa a ação imediatamente quando nenhum modal está fechando', () => {
      let executed = false;
      scheduleWhenModalsReady(() => (executed = true));
      expect(executed).toBeTrue();
    });

    it('adia a ação até o evento hidden.bs.modal', () => {
      beginModalClosing();

      let executed = false;
      scheduleWhenModalsReady(() => (executed = true));
      expect(executed).toBeFalse();

      document.dispatchEvent(new Event('hidden.bs.modal'));
      expect(executed).toBeTrue();
    });

    it('adia a ação e a executa no timeout de segurança se hidden nunca vier', () => {
      jasmine.clock().install();
      try {
        beginModalClosing();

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
      beginModalClosing();
      document.dispatchEvent(new Event('hidden.bs.modal'));

      let executed = false;
      scheduleWhenModalsReady(() => (executed = true));
      expect(executed).toBeTrue();
    });

    it('cancelamento impede a ação de disparar após o componente ser destruído', () => {
      jasmine.clock().install();
      try {
        beginModalClosing();

        let executed = false;
        const cancel = scheduleWhenModalsReady(() => (executed = true));

        expect(executed).toBeFalse();
        cancel();

        // Mesmo com hidden e timeout de segurança, a ação cancelada não roda.
        document.dispatchEvent(new Event('hidden.bs.modal'));
        jasmine.clock().tick(400);
        expect(executed).toBeFalse();
      } finally {
        jasmine.clock().uninstall();
      }
    });
  });

  describe('modalHiddenEvents', () => {
    let element: HTMLElement;

    beforeEach(() => {
      element = document.createElement('div');
      document.body.appendChild(element);
    });

    it('emite no evento hidden.bs.modal do elemento', () => {
      let emissions = 0;
      modalHiddenEvents(element).subscribe(() => emissions++);

      element.dispatchEvent(new Event('hidden.bs.modal'));
      expect(emissions).toBe(1);

      element.dispatchEvent(new Event('hidden.bs.modal'));
      expect(emissions).toBe(2);
    });

    it('não emite no hidden de outro elemento', () => {
      let emissions = 0;
      modalHiddenEvents(element).subscribe(() => emissions++);

      const other = document.createElement('div');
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
      modalHiddenEvents(element).subscribe({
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

    it('sequência hide → hidden → show não emite extra nem interfere', () => {
      // Simula a sequência de eventos de um ciclo de fechamento/abertura:
      // o hidden do elemento emite, e um disposed posterior apenas completa.
      let emissions = 0;
      let completed = false;
      modalHiddenEvents(element).subscribe({
        next: () => emissions++,
        complete: () => (completed = true),
      });

      element.dispatchEvent(new Event('hidden.bs.modal'));
      expect(emissions).toBe(1);
      expect(completed).toBeFalse();

      dispatchModalDisposed(element);
      expect(emissions).toBe(1);
      expect(completed).toBeTrue();
    });

    it('para de observar após unsubscribe', () => {
      let emissions = 0;
      const sub = modalHiddenEvents(element).subscribe(() => emissions++);

      sub.unsubscribe();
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