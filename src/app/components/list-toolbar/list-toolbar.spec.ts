import { Component, provideZonelessChangeDetection } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ListToolbar } from './list-toolbar';

describe('ListToolbar', () => {
  let fixture: ComponentFixture<unknown>;
  let host: { onQueryChange: jasmine.Spy; onRefresh: jasmine.Spy };

  const setup = (props: { label?: string; query?: string; loading?: boolean } = {}) => {
    @Component({
      imports: [ListToolbar],
      template: `<app-list-toolbar
        [label]="label"
        [query]="query"
        [loading]="loading"
        (queryChange)="onQueryChange($event)"
        (refreshList)="onRefresh()"
      />`,
    })
    class HostComponent {
      label = props.label ?? 'Buscar na lista';
      query = props.query ?? '';
      loading = props.loading ?? false;
      onQueryChange = jasmine.createSpy('onQueryChange');
      onRefresh = jasmine.createSpy('onRefresh');
    }

    TestBed.configureTestingModule({
      imports: [ListToolbar, HostComponent],
      providers: [provideZonelessChangeDetection()],
    });
    fixture = TestBed.createComponent(HostComponent);
    host = fixture.componentInstance as unknown as typeof host;
    fixture.detectChanges();
    return fixture;
  };

  it('should use default label when not provided', () => {
    setup();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('[role="search"]')?.getAttribute('aria-label')).toBe(
      'Buscar na lista',
    );
  });

  it('should render search input with provided query', () => {
    setup({ query: 'joao' });
    const input = (fixture.nativeElement as HTMLElement).querySelector(
      'input[type="search"]',
    ) as HTMLInputElement;
    expect(input.value).toBe('joao');
    expect(input.getAttribute('aria-label')).toBe('Buscar na lista');
  });

  it('should emit queryChange on input', () => {
    setup();
    const input = (fixture.nativeElement as HTMLElement).querySelector(
      'input[type="search"]',
    ) as HTMLInputElement;
    input.value = 'maria';
    input.dispatchEvent(new Event('input'));
    expect(host.onQueryChange).toHaveBeenCalledWith('maria');
  });

  it('should disable input and button when loading', () => {
    setup({ loading: true });
    const el = fixture.nativeElement as HTMLElement;
    expect((el.querySelector('input') as HTMLInputElement).disabled).toBeTrue();
    expect((el.querySelector('button') as HTMLButtonElement).disabled).toBeTrue();
  });

  it('should emit refreshList on button click', () => {
    setup();
    const button = (fixture.nativeElement as HTMLElement).querySelector(
      'button',
    ) as HTMLButtonElement;
    button.click();
    expect(host.onRefresh).toHaveBeenCalled();
  });
});