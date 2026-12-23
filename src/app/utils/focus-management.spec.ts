import { focusElement, focusMainHeading, trapTabKey } from './focus-management';

function flushAnimationFrame(): Promise<void> {
  return new Promise((resolve) => requestAnimationFrame(() => resolve()));
}

describe('focus-management', () => {
  describe('trapTabKey', () => {
    let container: HTMLElement;

    beforeEach(() => {
      document.body.innerHTML = '';
      container = document.createElement('div');
      container.innerHTML = `
        <button id="first">First</button>
        <input id="middle" />
        <button id="last" disabled>Disabled</button>
        <button id="last-visible">Last</button>
      `;
      document.body.appendChild(container);
    });

    afterEach(() => {
      document.body.innerHTML = '';
    });

    it('should ignore non-Tab keys', () => {
      const event = new KeyboardEvent('keydown', { key: 'Enter' });
      spyOn(event, 'preventDefault');
      trapTabKey(event, container);
      expect(event.preventDefault).not.toHaveBeenCalled();
    });

    it('should focus the container when there are no controls', () => {
      container.innerHTML = '';
      const event = new KeyboardEvent('keydown', { key: 'Tab' });
      spyOn(event, 'preventDefault');
      trapTabKey(event, container);
      expect(event.preventDefault).toHaveBeenCalled();
      expect(document.activeElement).toBe(container);
    });

    it('should wrap focus backwards to the last control', () => {
      const first = container.querySelector<HTMLElement>('#first')!;
      first.focus();
      const event = new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true });
      spyOn(event, 'preventDefault');
      trapTabKey(event, container);
      expect(event.preventDefault).toHaveBeenCalled();
      expect(document.activeElement).toBe(
        container.querySelector('#last-visible'),
      );
    });

    it('should wrap focus backwards when container itself has focus', () => {
      container.tabIndex = -1;
      container.focus();
      const event = new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true });
      spyOn(event, 'preventDefault');
      trapTabKey(event, container);
      expect(document.activeElement).toBe(
        container.querySelector('#last-visible'),
      );
    });

    it('should wrap focus forwards to the first control', () => {
      const last = container.querySelector<HTMLElement>('#last-visible')!;
      last.focus();
      const event = new KeyboardEvent('keydown', { key: 'Tab' });
      spyOn(event, 'preventDefault');
      trapTabKey(event, container);
      expect(event.preventDefault).toHaveBeenCalled();
      expect(document.activeElement).toBe(
        container.querySelector('#first'),
      );
    });
  });

  describe('focusElement', () => {
    afterEach(() => {
      document.body.innerHTML = '';
    });

    it('should focus the element matching the selector', async () => {
      const button = document.createElement('button');
      button.id = 'target';
      document.body.appendChild(button);

      focusElement('#target');
      await flushAnimationFrame();

      expect(document.activeElement).toBe(button);
    });

    it('should do nothing when the element is not found', async () => {
      const button = document.createElement('button');
      document.body.appendChild(button);
      button.focus();

      focusElement('#missing');
      await flushAnimationFrame();

      expect(document.activeElement).toBe(button);
    });

    it('should skip elements inside an inert subtree', async () => {
      const wrapper = document.createElement('div');
      wrapper.setAttribute('inert', '');
      const button = document.createElement('button');
      wrapper.appendChild(button);
      document.body.appendChild(wrapper);

      focusElement('button');
      await flushAnimationFrame();

      expect(document.activeElement).not.toBe(button);
    });
  });

  describe('focusMainHeading', () => {
    const originalTitle = document.title;

    afterEach(() => {
      document.body.innerHTML = '';
      document.title = originalTitle;
    });

    it('should focus the heading and update the title', async () => {
      document.body.innerHTML = `
        <main id="main-content">
          <h2>  Minhas   Turmas </h2>
        </main>
      `;
      // Reseta o título para que o teste seja determinístico mesmo quando
      // requestAnimationFrame de testes anteriores ainda está pendente.
      document.title = originalTitle;

      focusMainHeading();
      await flushAnimationFrame();

      expect(document.title).toContain('Minhas Turmas');
      expect(document.activeElement).toBe(
        document.querySelector('#main-content h2'),
      );
    });

    it('should focus #main-content when there is no heading', async () => {
      document.body.innerHTML = '<main id="main-content" tabindex="-1"></main>';

      focusMainHeading();
      await flushAnimationFrame();

      expect(document.activeElement).toBe(document.getElementById('main-content'));
    });

    it('should skip when a modal or sidebar is open', async () => {
      document.title = originalTitle;
      document.body.innerHTML = `
        <div class="modal show"><h2>Modal</h2></div>
        <main id="main-content"><h2>Conteúdo</h2></main>
      `;

      focusMainHeading();
      await flushAnimationFrame();

      expect(document.title).toBe(originalTitle);
      expect(document.activeElement).not.toBe(
        document.querySelector('#main-content h2'),
      );
    });

    it('should skip when the sidebar is open', async () => {
      document.title = originalTitle;
      document.body.innerHTML = `
        <div class="sidebar-open"></div>
        <main id="main-content"><h2>Conteúdo</h2></main>
      `;

      focusMainHeading();
      await flushAnimationFrame();

      expect(document.title).toBe(originalTitle);
    });

    it('should do nothing when there is no heading or main content', async () => {
      // Reseta o título porque um rAF pendente de testes anteriores
      // (ex.: accessible-modal) ainda pode escrever nele após este frame.
      document.title = originalTitle;
      focusMainHeading();
      await flushAnimationFrame();
      expect(document.title).toBe(originalTitle);
    });
  });
});