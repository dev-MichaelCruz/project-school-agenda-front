import { Component, provideZonelessChangeDetection } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { DataFeedback } from './data-feedback';
import { DataLoadState } from '../../utils/data-load-state';

describe('DataFeedback', () => {
  let fixture: ComponentFixture<unknown>;
  let host: { onRetry: jasmine.Spy };

  const setup = (state: DataLoadState | 'empty', emptyMessage?: string) => {
    @Component({
      imports: [DataFeedback],
      template: `<app-data-feedback
        [state]="state"
        [emptyMessage]="message"
        (retry)="onRetry()"
      />`,
    })
    class HostComponent {
      state = state;
      message = emptyMessage ?? 'Sem dados encontrados.';
      onRetry = jasmine.createSpy('onRetry');
    }

    TestBed.configureTestingModule({
      imports: [DataFeedback, HostComponent],
      providers: [provideZonelessChangeDetection()],
    });
    fixture = TestBed.createComponent(HostComponent);
    host = fixture.componentInstance as unknown as { onRetry: jasmine.Spy };
    fixture.detectChanges();
    return fixture;
  };

  for (const state of ['idle', 'loading'] as const) {
    it(`should show spinner in "${state}" state`, () => {
    setup(state);
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('.spinner-border')).toBeTruthy();
    expect(el.textContent).toContain('Carregando dados...');
    });

    it(`should use status role in "${state}" state`, () => {
      setup(state);
      const el = fixture.nativeElement as HTMLElement;
      expect(el.querySelector('.data-feedback')?.getAttribute('role')).toBe('status');
    });
  }

  it('should show timeout message with retry button', () => {
    const f = setup('timeout');
    const el = f.nativeElement as HTMLElement;
    expect(el.textContent).toContain('O tempo de espera se esgotou.');
    // A mensagem de estado vazio não deve aparecer em caso de timeout.
    expect(el.textContent).not.toContain('Sem dados encontrados.');
    expect(el.querySelector('.data-feedback')?.getAttribute('role')).toBe('status');
    el.querySelector<HTMLButtonElement>('button')!.click();
    expect(host.onRetry).toHaveBeenCalled();
  });

  it('should show error message with alert role and retry button', () => {
    const f = setup('error');
    const el = f.nativeElement as HTMLElement;
    expect(el.textContent).toContain('Não foi possível carregar os dados.');
    expect(el.querySelector('.data-feedback')?.getAttribute('role')).toBe('alert');
    el.querySelector<HTMLButtonElement>('button')!.click();
    expect(host.onRetry).toHaveBeenCalled();
  });

  it('should show custom empty message', () => {
    setup('empty', 'Nenhum aluno cadastrado.');
    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('Nenhum aluno cadastrado.');
    expect(el.querySelector('button')).toBeNull();
  });

  it('should use default empty message when not provided', () => {
    setup('empty');
    expect(fixture.nativeElement.textContent).toContain('Sem dados encontrados.');
  });
});