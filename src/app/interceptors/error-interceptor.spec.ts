import { HttpErrorResponse, HttpRequest, HttpResponse } from '@angular/common/http';
import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { of, throwError } from 'rxjs';
import { errorInterceptor } from './error-interceptor';
import { AuthService } from '../services/auth.service';
import { SessionEvents } from '../services/session-events';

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

  const makeNext = (result: any) =>
    ((req: HttpRequest<any>) => result) as any;

  it('should pass successful responses through', () => {
    const req = new HttpRequest('GET', '/api/test');
    let body: unknown;
    TestBed.runInInjectionContext(() => {
      errorInterceptor(req, makeNext(of(new HttpResponse({ body: { ok: true } })))).subscribe(
        (event) => (body = event),
      );
    });
    expect((body as any).body).toEqual({ ok: true });
  });

  it('should log and rethrow HttpErrorResponse', () => {
    const spy = spyOn(console, 'error');
    const req = new HttpRequest('GET', '/api/fail');
    const error = new HttpErrorResponse({ status: 500, statusText: 'Server Error', url: '/api/fail' });

    let caught: unknown;
    TestBed.runInInjectionContext(() => {
      errorInterceptor(req, makeNext(throwError(() => error))).subscribe({
        error: (e) => (caught = e),
      });
    });

    expect(caught).toBe(error);
    expect(spy).toHaveBeenCalledOnceWith(
      'HTTP 500 em GET /api/fail:',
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
      authMock.isLoggedIn = () => true;
      let expired = 0;
      sessionEvents.expired$.subscribe(() => expired++);

      const req = new HttpRequest('GET', '/api/protected');
      const error = new HttpErrorResponse({ status: 401, url: '/api/protected' });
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

    it('does not redirect on 401 when there is no active session (e.g. login failure)', () => {
      authMock.isLoggedIn = () => false;

      const req = new HttpRequest('GET', '/api/auth/login');
      const error = new HttpErrorResponse({ status: 401, url: '/api/auth/login' });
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

      const req = new HttpRequest('GET', '/api/anything');
      const error = new HttpErrorResponse({ status: 403, url: '/api/anything' });

      TestBed.runInInjectionContext(() => {
        errorInterceptor(req, makeNext(throwError(() => error))).subscribe({
          error: () => undefined,
        });
      });

      expect(authMock.logout).not.toHaveBeenCalled();
      expect(navigateSpy).not.toHaveBeenCalled();
    });
  });
});