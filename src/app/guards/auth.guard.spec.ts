import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRouteSnapshot, Router, UrlTree } from '@angular/router';
import { authGuard } from './auth.guard';
import { AuthService } from '../services/auth.service';
import { roleEnum } from '../types/role';

describe('authGuard', () => {
  let sessionSpy: { token: string; role: (typeof roleEnum)[keyof typeof roleEnum] } | null;
  let authSpy: { session: () => typeof sessionSpy };
  let createUrlTreeSpy: jasmine.Spy;
  let routerSpy: { createUrlTree: typeof createUrlTreeSpy };

  beforeEach(() => {
    sessionSpy = { token: 'tok', role: roleEnum.DIRECTOR };
    authSpy = { session: () => sessionSpy };
    createUrlTreeSpy = jasmine
      .createSpy('createUrlTree')
      .and.callFake((segments: string[]) => `/${segments.join('/')}` as unknown as UrlTree);
    routerSpy = { createUrlTree: createUrlTreeSpy as any };

    TestBed.configureTestingModule({
      providers: [
        { provide: AuthService, useValue: authSpy },
        { provide: Router, useValue: routerSpy },
        provideZonelessChangeDetection(),
      ],
    });
  });

  const runGuard = (data: Record<string, unknown> = {}) =>
    TestBed.runInInjectionContext(() =>
      authGuard({ data } as ActivatedRouteSnapshot, null as any),
    );

  it('redirects to login via UrlTree when there is no session', () => {
    sessionSpy = null;
    expect(runGuard()).toEqual('//login' as unknown as UrlTree);
    expect(createUrlTreeSpy).toHaveBeenCalledWith(['/login']);
  });

  it('should allow access when logged in without required role', () => {
    expect(runGuard()).toBeTrue();
    expect(createUrlTreeSpy).not.toHaveBeenCalled();
  });

  it('should allow access when logged in with matching role', () => {
    expect(runGuard({ role: roleEnum.DIRECTOR })).toBeTrue();
    expect(createUrlTreeSpy).not.toHaveBeenCalled();
  });

  it('redirects to the logged-in user home when required role does not match', () => {
    const result = runGuard({ role: roleEnum.TEACHER });
    expect(result).toEqual('//cadastrar-familia' as unknown as UrlTree);
    expect(createUrlTreeSpy).toHaveBeenCalledWith(['/cadastrar-familia']);
  });
});