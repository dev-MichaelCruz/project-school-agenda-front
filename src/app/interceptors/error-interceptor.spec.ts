import { HttpErrorResponse, HttpEvent, HttpHandlerFn, HttpHeaders, HttpRequest, HttpResponse } from '@angular/common/http';
import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { Observable, of, throwError } from 'rxjs';
import { errorInterceptor } from './error-interceptor';
import { AuthService } from '../services/auth.service';
import { SessionEvents } from '../services/session-events';
import { api_service } from '../services/base-url';
import { saveSession } from '../services/session-storage';
import { roleEnum } from '../types/role';

describe('errorInterceptor', () => {
  let navigateSpy: jasmine.Spy;
  let authMock: { isLoggedIn: () => boolean; logout: jasmine.Spy };
  let sessionEvents: SessionEvents;

  beforeEach(() => {
    sessionStorage.clear();
    navigateSpy = jasmine.createSpy('navigate').and.resolveTo(true);
    authMock = { isLoggedIn: () => false, logout: jasmine.createSpy('logout') };
    sessionEvents = new SessionEvents();

    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        { provide: Router, useValue: { navigate: navigateSpy } },
        { provide: AuthService, useValue: authMock },
        { provide: SessionEvents, useValue: sessionEvents },
      ],
    });
  });

  afterEach(() => sessionStorage.clear());

  // Handler fake: qualquer request "responde" com o valor pré-definido.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const makeNext = (result: any): HttpHandlerFn => () => result as Observable<HttpEvent<unknown>>;

  it('should pass successful responses through', () => {
    const req = new HttpRequest('GET', '/api/test');
    let body: unknown;
    TestBed.runInInjectionContext(() => {
      errorInterceptor(req, makeNext(of(new HttpResponse({ body: { ok: true } })))).subscribe(
        (event) => (body = event),
      );
    });
    expect((body as HttpResponse<unknown>).body).toEqual({ ok: true });
  });

  it('should log and rethrow HttpErrorResponse', () => {
    const spy = spyOn(console, 'error');
    const req = new HttpRequest('GET', `${api_service}/api/fail`);
    const error = new HttpErrorResponse({ status: 500, statusText: 'Server Error', url: req.url });

    let caught: unknown;
    TestBed.runInInjectionContext(() => {
      errorInterceptor(req, makeNext(throwError(() => error))).subscribe({
        error: (e) => (caught = e),
      });
    });

    expect(caught).toBe(error);
    expect(spy).toHaveBeenCalledOnceWith(
      `HTTP 500 em GET ${api_service}/api/fail:`,
      jasmine.any(String),
    );
  });

  it('should rethrow non-HTTP errors without logging', () => {
    const spy = spyOn(console, 'error');
    const req = new HttpRequest('GET', '/api/fail');
    const error = new Error('network down');

    let caught: unknown;
    TestBed.runInInjectionContext(() => {
      errorInterceptor(req, makeNext(throwError(() => error))).subscribe({
        error: (e) => (caught = e),
      });
    });

    expect(caught).toBe(error);
    expect(spy).not.toHaveBeenCalled();
  });

  describe('401 / sessão expirada', () => {
    it('ends the session, emits SessionEvents and redirects to /login on 401', () => {
      saveSession({ token: 'tok-abc', role: roleEnum.TEACHER });
      authMock.isLoggedIn = () => true;
      let expired = 0;
      sessionEvents.expired$.subscribe(() => expired++);

      // A 401 da sessão atual exige o token da sessão na request, como o
      // authInterceptor injetaria em uma requisição real.
      const req = new HttpRequest('GET', `${api_service}/protected`, {
        headers: new HttpHeaders().set('Authorization', 'Bearer tok-abc'),
      });
      const error = new HttpErrorResponse({ status: 401, url: req.url });
      spyOn(console, 'error');

      TestBed.runInInjectionContext(() => {
        errorInterceptor(req, makeNext(throwError(() => error))).subscribe({
          error: () => undefined,
        });
      });

      expect(authMock.logout).toHaveBeenCalled();
      expect(expired).toBe(1);
      expect(navigateSpy).toHaveBeenCalledWith(['/login']);
    });

    it('não encerra sessão iniciada depois por um 401 de requisição anônima', () => {
      // A request saiu anônima (ex.: login) e falhou com 401, mas entre
      // então uma nova sessão foi iniciada — ela não deve ser encerrada.
      authMock.isLoggedIn = () => true;
      saveSession({ token: 'tok-atual', role: roleEnum.TEACHER });
      spyOn(console, 'error');

      const req = new HttpRequest('GET', `${api_service}/auth/login`);
      const error = new HttpErrorResponse({ status: 401, url: req.url });

      TestBed.runInInjectionContext(() => {
        errorInterceptor(req, makeNext(throwError(() => error))).subscribe({
          error: () => undefined,
        });
      });

      expect(authMock.logout).not.toHaveBeenCalled();
      expect(navigateSpy).not.toHaveBeenCalled();
    });

    it('does not redirect on 401 when there is no active session (e.g. login failure)', () => {
      authMock.isLoggedIn = () => false;

      const req = new HttpRequest('GET', `${api_service}/auth/login`);
      const error = new HttpErrorResponse({ status: 401, url: req.url });
      spyOn(console, 'error');

      TestBed.runInInjectionContext(() => {
        errorInterceptor(req, makeNext(throwError(() => error))).subscribe({
          error: () => undefined,
        });
      });

      expect(authMock.logout).not.toHaveBeenCalled();
      expect(navigateSpy).not.toHaveBeenCalled();
    });

    it('ignores other HTTP statuses', () => {
      authMock.isLoggedIn = () => true;
      spyOn(console, 'error');

      const req = new HttpRequest('GET', `${api_service}/anything`);
      const error = new HttpErrorResponse({ status: 403, url: req.url });

      TestBed.runInInjectionContext(() => {
        errorInterceptor(req, makeNext(throwError(() => error))).subscribe({
          error: () => undefined,
        });
      });

      expect(authMock.logout).not.toHaveBeenCalled();
      expect(navigateSpy).not.toHaveBeenCalled();
    });

    it('ignora 401 de uma sessão anterior (token da request ≠ sessão atual)', () => {
      // Sessão atual tem token NEW; a request obsoleta saiu com token OLD.
      saveSession({ token: 'tok-new', role: roleEnum.TEACHER });
      authMock.isLoggedIn = () => true;
      spyOn(console, 'error');

      const req = new HttpRequest('GET', `${api_service}/classrooms/my/teacher`, {
        headers: new HttpHeaders().set('Authorization', 'Bearer tok-old'),
      });
      const error = new HttpErrorResponse({ status: 401, url: req.url });

      TestBed.runInInjectionContext(() => {
        errorInterceptor(req, makeNext(throwError(() => error))).subscribe({
          error: () => undefined,
        });
      });

      expect(authMock.logout).not.toHaveBeenCalled();
      expect(navigateSpy).not.toHaveBeenCalled();
    });

    it('encerra a sessão em 401 da sessão atual', () => {
      const currentToken = 'tok-current';
      saveSession({ token: currentToken, role: roleEnum.TEACHER });
      authMock.isLoggedIn = () => true;
      spyOn(console, 'error');

      const req = new HttpRequest('GET', `${api_service}/classrooms/my/teacher`, {
        headers: new HttpHeaders().set('Authorization', `Bearer ${currentToken}`),
      });
      const error = new HttpErrorResponse({ status: 401, url: req.url });

      TestBed.runInInjectionContext(() => {
        errorInterceptor(req, makeNext(throwError(() => error))).subscribe({
          error: () => undefined,
        });
      });

      expect(authMock.logout).toHaveBeenCalled();
      expect(navigateSpy).toHaveBeenCalledWith(['/login']);
    });
  });

  describe('escopo da API', () => {
    it('não loga nem trata erros de URLs que apenas casam por prefixo com a API', () => {
      const spy = spyOn(console, 'error');
      authMock.isLoggedIn = () => true;

      // Mesma origem, mas o caminho é "/api-extra/..." — fora da API ("/api/").
      const apiBase = api_service.replace(/\/+$/, '');
      const req = new HttpRequest('GET', `${apiBase}-extra/rota`);
      const error = new HttpErrorResponse({ status: 401, url: req.url });

      TestBed.runInInjectionContext(() => {
        errorInterceptor(req, makeNext(throwError(() => error))).subscribe({
          error: () => undefined,
        });
      });

      expect(spy).not.toHaveBeenCalled();
      expect(authMock.logout).not.toHaveBeenCalled();
      expect(navigateSpy).not.toHaveBeenCalled();
    });

    it('não loga nem trata erros de requisições fora da API', () => {
      const spy = spyOn(console, 'error');
      authMock.isLoggedIn = () => true;

      const req = new HttpRequest('GET', 'https://exemplo.com/outro-lado');
      const error = new HttpErrorResponse({ status: 401, url: req.url });

      TestBed.runInInjectionContext(() => {
        errorInterceptor(req, makeNext(throwError(() => error))).subscribe({
          error: () => undefined,
        });
      });

      expect(spy).not.toHaveBeenCalled();
      expect(authMock.logout).not.toHaveBeenCalled();
      expect(navigateSpy).not.toHaveBeenCalled();
    });
  });
});