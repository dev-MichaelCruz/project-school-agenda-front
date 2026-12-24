import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideZonelessChangeDetection } from '@angular/core';
import { Router } from '@angular/router';
import { Observable, of, throwError } from 'rxjs';

import { Login } from './login';
import { AuthService } from '../../../services/auth.service';
import { roleEnum } from '../../../types/role';

describe('Login', () => {
  let component: Login;
  let fixture: ComponentFixture<Login>;
  let authMock: { login: jasmine.Spy };
  let navigateSpy: jasmine.Spy;

  beforeEach(async () => {
    authMock = {
      login: jasmine.createSpy('login'),
    };
    navigateSpy = jasmine.createSpy('navigate').and.resolveTo(true);

    await TestBed.configureTestingModule({
      imports: [Login],
      providers: [
        provideZonelessChangeDetection(),
        { provide: AuthService, useValue: authMock },
        { provide: Router, useValue: { navigate: navigateSpy } },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(Login);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('should mark fields as touched and not login when form is invalid', () => {
    component.onSubmit();
    expect(component.form.touched).toBeTrue();
    expect(authMock.login).not.toHaveBeenCalled();
  });

  for (const [role, expectedRoute] of [
    [roleEnum.DIRECTOR, '/cadastrar-familia'],
    [roleEnum.TEACHER, '/adicionar-anotacoes'],
    [roleEnum.RESPONSIBLE, '/responsavel/adicionar-anotacoes'],
  ] as const) {
    it(`should navigate to ${expectedRoute} route after login as ${role}`, () => {
      authMock.login.and.returnValue(of({ token: 'abc', role }));

      component.form.setValue({ email: 'a@b.com', password: '123456' });
      component.onSubmit();

      expect(authMock.login).toHaveBeenCalledWith('a@b.com', '123456');
      expect(navigateSpy).toHaveBeenCalledWith([expectedRoute]);
    });
  }

  it('should show error message when login fails', () => {
    authMock.login.and.returnValue(throwError(() => new Error('401')));

    component.form.setValue({ email: 'a@b.com', password: '123456' });
    component.onSubmit();

    expect(component.error()).toBe('Email ou senha inválidos');
    expect(navigateSpy).not.toHaveBeenCalled();
    expect(component.enviando()).toBeFalse();
  });

  it('deve bloquear envio duplicado enquanto o login está pendente', () => {
    // Retorno "pendente": um Observable que nunca emite nem completa.
    const pendente$ = new Observable<never>(() => { /* mantém a assinatura pendente */ });
    authMock.login.and.returnValue(pendente$);

    component.form.setValue({ email: 'a@b.com', password: '123456' });
    component.onSubmit();

    expect(authMock.login).toHaveBeenCalledTimes(1);
    expect(component.enviando()).toBeTrue();

    // Segunda tentativa com requisição pendente: não dispara novo login.
    component.onSubmit();
    expect(authMock.login).toHaveBeenCalledTimes(1);
  });

  it('deve limpar o formulário ao resetar', () => {
    component.form.setValue({ email: 'a@b.com', password: '123456' });
    component.form.reset();

    expect(component.form.value.email).toBe('');
    expect(component.form.value.password).toBe('');
    expect(component.form.touched).toBeFalse();
  });
});
