import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideZonelessChangeDetection, signal } from '@angular/core';
import { provideRouter } from '@angular/router';
import { routes } from '../../app.routes';

import { Sidebar } from './sidebar';
import { AuthService } from '../../services/auth.service';
import { Role, roleEnum } from '../../types/role';

describe('Sidebar', () => {
  let component: Sidebar;
  let fixture: ComponentFixture<Sidebar>;
  // O mock precisa de um signal real: o computed menuItems depende de
  // auth.role(), então uma função comum não invalida o recomputo.
  let roleSignal = signal<Role | null>(null);

  beforeEach(async () => {
    roleSignal = signal<Role | null>(null);

    await TestBed.configureTestingModule({
      imports: [Sidebar],
      providers: [
        provideZonelessChangeDetection(),
        provideRouter(routes),
        {
          provide: AuthService,
          useValue: { role: roleSignal.asReadonly() },
        },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(Sidebar);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('should ignore keydown when modal is closed', () => {
    const spy = spyOn(component.menuClose, 'emit');
    const event = new KeyboardEvent('keydown', { key: 'Escape' });
    spyOn(event, 'preventDefault');

    component.onKeydown(event);

    expect(event.preventDefault).not.toHaveBeenCalled();
    expect(spy).not.toHaveBeenCalled();
  });

  it('should emit menuClose on Escape when modal is open', () => {
    const spy = spyOn(component.menuClose, 'emit');
    fixture.componentRef.setInput('modal', true);
    const event = new KeyboardEvent('keydown', { key: 'Escape' });
    spyOn(event, 'preventDefault');

    component.onKeydown(event);

    expect(event.preventDefault).toHaveBeenCalled();
    expect(spy).toHaveBeenCalled();
  });

  it('should trap tab keys inside the sidebar when modal is open', () => {
    fixture.componentRef.setInput('modal', true);
    fixture.detectChanges();
    const container = fixture.nativeElement as HTMLElement;

    // Chama onKeydown diretamente com currentTarget definido para que o
    // branch de Tab (trapTabKey) seja exercitado sem depender de dispatch.
    const event = new KeyboardEvent('keydown', { key: 'Tab' });
    Object.defineProperty(event, 'currentTarget', { value: container });
    spyOn(event, 'preventDefault');
    component.onKeydown(event);

    expect(event.preventDefault).not.toHaveBeenCalled();
  });

  it('should list sidebar routes for the current role', () => {
    roleSignal.set(roleEnum.DIRECTOR);
    fixture.detectChanges();
    roleSignal.set(roleEnum.DIRECTOR);
    fixture.detectChanges();

    const routes = component.menuItems().map((item) => item.route);
    expect(routes).toContain('/cadastrar-familia');
    expect(routes).toContain('/logout');
    expect(routes).not.toContain('/adicionar-anotacoes');
  });

  it('should show teacher routes for the teacher role', () => {
    roleSignal.set(roleEnum.TEACHER);
    fixture.detectChanges();

    const routes = component.menuItems().map((item) => item.route);
    expect(routes).toContain('/adicionar-anotacoes');
    expect(routes).toContain('/visualizar-anotacoes');
    expect(routes).not.toContain('/cadastrar-familia');
  });
});
