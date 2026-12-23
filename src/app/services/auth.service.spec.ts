import { TestBed } from '@angular/core/testing';
import { provideZonelessChangeDetection } from '@angular/core';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting, HttpTestingController } from '@angular/common/http/testing';
import { AuthService } from './auth.service';
import { api_service } from './base-url';
import { roleEnum } from '../types/role';
import { EMPTY } from 'rxjs';
import { saveSession } from './session-storage';
import { StudentsService } from './students/students.service';

interface LoginResponse {
  token?: string | number | object;
  accessToken?: string;
  access_token?: string;
  role?: string;
  user?: { role?: string };
}

const LOGIN_URL = `${api_service}/auth/login`;

describe('AuthService', () => {
  let httpTesting: HttpTestingController;

  // Configura o TestBed SEM instanciar o AuthService.
  // O service é injetado em cada teste — assim podemos
  // pré-popular o sessionStorage ANTES da 1ª leitura dele.
  beforeEach(() => {
    sessionStorage.clear();

    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        provideHttpClient(),
        provideHttpClientTesting(),
      ],
    });

    httpTesting = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpTesting.verify();
    sessionStorage.clear();
  });

  // ── Helpers ──────────────────────────────────────────────────────────────

  function injectService(): AuthService {
    return TestBed.inject(AuthService);
  }

  /** Dispara login, flusha a resposta e devolve spies next/error. */
  function performLogin(
    service: AuthService,
    response: unknown,
  ): { next: jasmine.Spy; error: jasmine.Spy } {
    const next = jasmine.createSpy('next');
    const error = jasmine.createSpy('error');

    service.login('aluno@escola.com', 'senha123').subscribe({ next, error });
    httpTesting.expectOne(LOGIN_URL).flush(response as object);
    return { next, error };
  }

  function assertNextCalledWith(spy: jasmine.Spy, session: object): void {
    expect(spy).toHaveBeenCalledOnceWith(session);
  }

  function assertErrorCalledWith(spy: jasmine.Spy, message: string): void {
    expect(spy).toHaveBeenCalledTimes(1);
    const err = spy.calls.mostRecent().args[0] as Error;
    expect(err).toBeInstanceOf(Error);
    expect(err.message).toBe(message);
  }

  function assertNoSideEffects(service: AuthService): void {
    expect(sessionStorage.getItem('session')).toBeNull();
    expect(service.isLoggedIn()).toBeFalse();
    expect(service.role()).toBeNull();
    expect(service.session()).toBeNull();
  }

  // ── Testes ───────────────────────────────────────────────────────────────

  describe('inicialização', () => {
    it('should be created', () => {
      expect(injectService()).toBeTruthy();
    });

    it('deve iniciar deslogado quando não há sessão persistida', () => {
      const service = injectService();

      expect(service.isLoggedIn()).toBeFalse();
      expect(service.role()).toBeNull();
    });

    it('deve restaurar a sessão a partir do sessionStorage', () => {
      saveSession({ token: 'abc123', role: roleEnum.TEACHER });

      const service = injectService();

      expect(service.isLoggedIn()).toBeTrue();
      expect(service.role()).toBe(roleEnum.TEACHER);
      expect(service.session()).toEqual({ token: 'abc123', role: roleEnum.TEACHER });
    });

    it('deve ignorar valores de role inválidos no sessionStorage', () => {
      sessionStorage.setItem(
        'session',
        JSON.stringify({ token: 'abc123', role: 'hacker' }),
      );
      // (chave única 'session', payload com role fora do enum)

      const service = injectService();

      expect(service.isLoggedIn()).toBeFalse();
      expect(service.role()).toBeNull();
    });

    it('não deve considerar autenticado quando há role mas não há token', () => {
      sessionStorage.setItem(
        'session',
        JSON.stringify({ role: roleEnum.TEACHER }),
      );

      const service = injectService();

      expect(service.isLoggedIn()).toBeFalse();
      expect(service.role()).toBeNull();
      expect(service.session()).toBeNull();
    });
  });

  describe('login', () => {
    it('deve enviar email e senha no body da requisição', () => {
      const service = injectService();
      service.login('aluno@escola.com', 'senha123').subscribe();

      const req = httpTesting.expectOne(LOGIN_URL);
      expect(req.request.method).toBe('POST');
      expect(req.request.body).toEqual({
        email: 'aluno@escola.com',
        password: 'senha123',
      });
    });

    it('deve aceitar token no campo "token"', () => {
      const service = injectService();
      const { next, error } = performLogin(service, { token: 'tok-1', role: roleEnum.TEACHER });

      expect(error).not.toHaveBeenCalled();
      assertNextCalledWith(next, { token: 'tok-1', role: roleEnum.TEACHER });
      expect(service.isLoggedIn()).toBeTrue();
      expect(service.role()).toBe(roleEnum.TEACHER);
      expect(service.session()).toEqual({ token: 'tok-1', role: roleEnum.TEACHER });
    });

    it('deve aceitar token no campo "accessToken"', () => {
      const service = injectService();
      const { next, error } = performLogin(service, { accessToken: 'tok-2', role: roleEnum.DIRECTOR });

      expect(error).not.toHaveBeenCalled();
      assertNextCalledWith(next, { token: 'tok-2', role: roleEnum.DIRECTOR });
    });

    it('deve aceitar token no campo "access_token" (snake_case)', () => {
      const service = injectService();
      const { next, error } = performLogin(service, { access_token: 'tok-3', role: roleEnum.RESPONSIBLE });

      expect(error).not.toHaveBeenCalled();
      assertNextCalledWith(next, { token: 'tok-3', role: roleEnum.RESPONSIBLE });
    });

    it('deve preferir "role" top-level sobre "user.role"', () => {
      const service = injectService();
      const { next, error } = performLogin(service, {
        token: 'tok-4',
        role: roleEnum.TEACHER,
        user: { role: roleEnum.DIRECTOR },
      });

      expect(error).not.toHaveBeenCalled();
      assertNextCalledWith(next, { token: 'tok-4', role: roleEnum.TEACHER });
    });

    it('deve usar "user.role" como fallback quando não há "role" top-level', () => {
      const service = injectService();
      const { next, error } = performLogin(service, { token: 'tok-5', user: { role: roleEnum.RESPONSIBLE } });

      expect(error).not.toHaveBeenCalled();
      assertNextCalledWith(next, { token: 'tok-5', role: roleEnum.RESPONSIBLE });
    });

    it('deve rejeitar resposta sem token', () => {
      const service = injectService();
      const { next, error } = performLogin(service, { role: roleEnum.TEACHER });

      expect(next).not.toHaveBeenCalled();
      assertErrorCalledWith(error, 'Resposta de login inválida');
      assertNoSideEffects(service);
    });

    it('deve rejeitar resposta com role inválida', () => {
      const service = injectService();
      const { next, error } = performLogin(service, { token: 'tok-6', role: 'SUPERADMIN' });

      expect(next).not.toHaveBeenCalled();
      assertErrorCalledWith(error, 'Resposta de login inválida');
      assertNoSideEffects(service);
    });

    it('deve rejeitar resposta vazia', () => {
      const service = injectService();
      const { next, error } = performLogin(service, {});

      expect(next).not.toHaveBeenCalled();
      assertErrorCalledWith(error, 'Resposta de login inválida');
    });

    it('deve rejeitar resposta sem corpo (completa sem valores)', () => {
      const service = injectService();
      const error = jasmine.createSpy('error');

      service.login('aluno@escola.com', 'senha123').subscribe({ error });
      // flush(null) entrega um corpo nulo que passa pelo throwIfEmpty
      // (que só rejeita complete() sem valores) e falha no parseCredentials.
      httpTesting.expectOne(LOGIN_URL).flush(null);

      expect(error).toHaveBeenCalled();
      assertNoSideEffects(service);
    });

    it('deve rejeitar quando a resposta completa sem valor (throwIfEmpty)', () => {
      const service = injectService();
      const error = jasmine.createSpy('error');

      // Redireciona o Observable do HttpClient para um stream vazio:
      // isso exercita o factory do throwIfEmpty dentro de login().
      spyOn(service['http'], 'post').and.returnValue(EMPTY);

      service.login('aluno@escola.com', 'senha123').subscribe({ error });

      assertErrorCalledWith(error, 'Resposta de login vazia');
      assertNoSideEffects(service);
    });
  });

  describe('logout', () => {
    it('deve limpar o sessionStorage e os signals', () => {
      saveSession({ token: 'abc', role: roleEnum.TEACHER });

      const service = injectService();
      expect(service.isLoggedIn()).toBeTrue();

      service.logout();

      expect(sessionStorage.getItem('session')).toBeNull();
      expect(service.isLoggedIn()).toBeFalse();
      expect(service.role()).toBeNull();
      expect(service.session()).toBeNull();
    });

    it('deve ser idempotente quando já deslogado', () => {
      const service = injectService();

      expect(() => service.logout()).not.toThrow();
      expect(service.isLoggedIn()).toBeFalse();
      expect(service.role()).toBeNull();
    });

    it('deve invalidar os caches de domínio ao sair', () => {
      saveSession({ token: 'abc', role: roleEnum.DIRECTOR });

      const students = TestBed.inject(StudentsService);
      students.getByClassroom(1).subscribe();
      httpTesting
        .expectOne(`${api_service}/classrooms/1/students`)
        .flush({
          students: [
            {
              id: 7,
              name: 'Aluno A',
              birthDate: '2015-01-01',
              gender: 'MALE',
              classroomId: 1,
              classroomName: 'Turma A',
            },
          ],
        });
      // O cache precisa estar populado para a limpeza ser verificável.
      expect(students.students().length).toBe(1);

      const service = injectService();
      service.logout();

      expect(students.students()).toEqual([]);
    });
  });

  describe('troca de usuário', () => {
    it('deve invalidar os caches da sessão anterior ao logar com outro usuário', () => {
      // Sessão A já autenticada, com cache populate.
      saveSession({ token: 'tok-a', role: roleEnum.DIRECTOR });

      const students = TestBed.inject(StudentsService);
      students.getByClassroom(1).subscribe();
      httpTesting.expectOne(`${api_service}/classrooms/1/students`).flush({
        students: [
          {
            id: 7,
            name: 'Aluno A',
            birthDate: '2015-01-01',
            gender: 'MALE',
            classroomId: 1,
            classroomName: 'Turma A',
          },
        ],
      });
      expect(students.students().length).toBe(1);

      // Login com usuário B: cache da sessão A deve ser descartado.
      const service = injectService();
      performLogin(service, { token: 'tok-b', role: roleEnum.TEACHER });

      expect(service.session()).toEqual({ token: 'tok-b', role: roleEnum.TEACHER });
      expect(students.students()).toEqual([]);
    });

    it('deve manter caches ao renovar a mesma sessão (mesmo token)', () => {
      saveSession({ token: 'tok-same', role: roleEnum.DIRECTOR });

      const students = TestBed.inject(StudentsService);
      students.getByClassroom(1).subscribe();
      httpTesting.expectOne(`${api_service}/classrooms/1/students`).flush({
        students: [
          {
            id: 7,
            name: 'Aluno A',
            birthDate: '2015-01-01',
            gender: 'MALE',
            classroomId: 1,
            classroomName: 'Turma A',
          },
        ],
      });

      const service = injectService();
      performLogin(service, { token: 'tok-same', role: roleEnum.DIRECTOR });

      expect(students.students().length).toBe(1);
    });
  });

  describe('validação de token', () => {
    const invalidTokens: [string, LoginResponse][] = [
      ['token vazio', { token: '', role: roleEnum.TEACHER }],
      ['token só com espaços', { token: '   ', role: roleEnum.TEACHER }],
      ['token não-string', { token: 123, role: roleEnum.TEACHER }],
      ['token objeto', { token: { value: 'x' }, role: roleEnum.TEACHER }],
    ];
    for (const [label, response] of invalidTokens) {
      it(`deve rejeitar login com ${label}`, () => {
        const service = injectService();
        const { next, error } = performLogin(service, response);

        expect(next).not.toHaveBeenCalled();
        assertErrorCalledWith(error, 'Resposta de login inválida');
        assertNoSideEffects(service);
      });
    }

    it('deve aceitar token com conteúdo não vazio', () => {
      const service = injectService();
      const { next, error } = performLogin(service, {
        token: 'eyJhbGciOiJIUzI1NiJ9.abc',
        role: roleEnum.TEACHER,
      });

      expect(error).not.toHaveBeenCalled();
      expect(next).toHaveBeenCalled();
      expect(service.session()?.token).toBe('eyJhbGciOiJIUzI1NiJ9.abc');
    });
  });
});
