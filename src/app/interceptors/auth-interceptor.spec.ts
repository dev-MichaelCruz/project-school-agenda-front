import { TestBed } from '@angular/core/testing';
import { provideZonelessChangeDetection } from '@angular/core';
import { HttpHandlerFn, HttpRequest, HttpResponse } from '@angular/common/http';
import { of } from 'rxjs';

import { authInterceptor } from './auth-interceptor';

describe('authInterceptor', () => {
  let forwarded: HttpRequest<any> | null;

  const next: HttpHandlerFn = (req) => {
    forwarded = req;
    return of(new HttpResponse({ status: 200 }));
  };

  const run = (url: string) => {
    forwarded = null;
    const req = new HttpRequest('GET', url);
    TestBed.runInInjectionContext(() => authInterceptor(req, next).subscribe());
    return forwarded!;
  };

  beforeEach(() => {
    sessionStorage.clear();
    TestBed.configureTestingModule({ providers: [provideZonelessChangeDetection()] });
  });

  afterEach(() => sessionStorage.clear());

  it('should be created', () => {
    expect(authInterceptor).toBeTruthy();
  });

  it('should not set Authorization header when there is no token', () => {
    const req = run('/api/anything');
    expect(req.headers.has('Authorization')).toBeFalse();
  });

  it('should set Authorization header when a session exists', () => {
    sessionStorage.setItem(
      'session',
      JSON.stringify({ token: 'abc123', role: 'TEACHER' }),
    );
    const req = run('/api/anything');
    expect(req.headers.get('Authorization')).toBe('Bearer abc123');
  });

  it('should not set Authorization header when the session has no token', () => {
    sessionStorage.setItem('session', JSON.stringify({ role: 'TEACHER' }));
    const req = run('/api/anything');
    expect(req.headers.has('Authorization')).toBeFalse();
  });
});
