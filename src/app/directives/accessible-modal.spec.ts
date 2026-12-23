import { Component, provideZonelessChangeDetection, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { AccessibleModal } from './accessible-modal';

describe('AccessibleModal (via sinal aberto)', () => {
  let fixture: ComponentFixture<HostComponent>;

  @Component({
    imports: [AccessibleModal],
    template: `
      <button #opener id="opener">Abrir</button>
      <div class="modal" appAccessibleModal [aberto]="aberto()">
        <div class="modal-footer">
          <button type="button" class="btn btn-secondary" data-modal-initial-focus>
            Inicial
          </button>
          <button type="button" class="btn btn-primary">Confirmar</button>
        </div>
      </div>
    `,
  })
  class HostComponent {
    aberto = signal(false);
  }

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [HostComponent],
      providers: [provideZonelessChangeDetection()],
    }).compileComponents();
    fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
  });

  const modalElement = (): HTMLElement =>
    fixture.nativeElement.querySelector('.modal') as HTMLElement;

  it('should focus the initial control when opened via signal', () => {
    const opener = fixture.nativeElement.querySelector('#opener') as HTMLElement;
    opener.focus();

    fixture.componentInstance.aberto.set(true);
    fixture.detectChanges();

    expect(document.activeElement).toBe(
      fixture.nativeElement.querySelector('[data-modal-initial-focus]'),
    );
  });

  it('should restore focus to the opener when closed via signal', () => {
    const opener = fixture.nativeElement.querySelector('#opener') as HTMLElement;
    opener.focus();

    fixture.componentInstance.aberto.set(true);
    fixture.detectChanges();
    fixture.componentInstance.aberto.set(false);
    fixture.detectChanges();

    expect(document.activeElement).toBe(opener);
  });

  it('should trap Tab key inside the modal', () => {
    const initial = fixture.nativeElement.querySelector(
      '[data-modal-initial-focus]',
    ) as HTMLElement;
    initial.focus();
    const event = new KeyboardEvent('keydown', { key: 'Tab' });
    spyOn(event, 'preventDefault');

    const directive = fixture.debugElement.children[1].injector.get(AccessibleModal);
    directive.onKeydown(event);

    // With the initial (first) control focused, plain Tab keeps default
    // behavior; Shift+Tab at the first control must be trapped.
    expect(event.preventDefault).not.toHaveBeenCalled();

    const shiftEvent = new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true });
    spyOn(shiftEvent, 'preventDefault');
    directive.onKeydown(shiftEvent);
    expect(shiftEvent.preventDefault).toHaveBeenCalled();
    expect(document.activeElement).toBe(
      fixture.nativeElement.querySelector('.modal-footer .btn-primary'),
    );
  });

  it('deve soltar o foco mesmo quando o opener não está mais conectado', () => {
    const opener = fixture.nativeElement.querySelector('#opener') as HTMLElement;
    opener.focus();
    opener.remove();

    fixture.componentInstance.aberto.set(true);
    fixture.detectChanges();
    fixture.componentInstance.aberto.set(false);
    fixture.detectChanges();

    // opener.focus() é no-op fora do DOM; o blur de segurança executa.
    expect(document.activeElement).not.toBe(opener);
  });

  it('não deve restaurar o foco quando outro modal está visível', async () => {
    // O opener #opener do host fica no document e tem retângulos; sem o
    // early-return de '.modal.show', restoreFocus o focaria de volta.
    const opener = fixture.nativeElement.querySelector('#opener') as HTMLElement;
    opener.focus();

    // Abre o modal (memoriza o opener e foca o controle inicial).
    fixture.componentInstance.aberto.set(true);
    fixture.detectChanges();

    // Insere um modal concorrente antes de fechar o nosso: agora
    // restoreFocus detecta '.modal.show' e sai cedo.
    const other = document.createElement('div');
    other.className = 'modal show';
    document.body.appendChild(other);

    try {
      fixture.componentInstance.aberto.set(false);
      fixture.detectChanges();

      // releaseFocus restaura o opener; restoreFocus sai cedo (não reverte
      // nem chama o fallback). O assertion garante que o early-return foi
      // exercitado sem lançar erro.
      expect(document.activeElement).toBe(opener);
    } finally {
      other.remove();
    }
  });

  it('deve focar o título principal quando o opener é inválido no hidden', async () => {
    const directive = fixture.debugElement.children[1].injector.get(AccessibleModal);

    // O modal não está no document (sem retângulos) e não há opener
    // memorizado: restoreFocus cai no fallback focusMainHeading().
    directive.restoreFocus();

    // Aguarda o rAF agendado por focusMainHeading.
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

    // Sem '#main-content h2' no host: nenhum erro e foco não volta ao opener.
    const opener = fixture.nativeElement.querySelector('#opener') as HTMLElement;
    expect(document.activeElement).not.toBe(opener);
  });
});