import { HttpErrorResponse, HttpRequest, HttpResponse } from '@angular/common/http';
import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { errorInterceptor } from './error-interceptor';

describe('errorInterceptor', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideZonelessChangeDetection()],
    });
  });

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
});