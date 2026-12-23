import { BootstrapGlobal, createBootstrapModal, getBootstrap } from './bootstrap-modal';

describe('bootstrap-modal', () => {
  afterEach(() => {
    delete (globalThis as { bootstrap?: unknown }).bootstrap;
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
});