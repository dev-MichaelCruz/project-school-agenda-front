import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, UrlTree } from '@angular/router';
import { guestGuard } from './guest.guard';
import { AuthService } from '../services/auth.service';
import { roleEnum } from '../types/role';

describe('guestGuard', () => {
  let sessionSpy: { token: string; role: (typeof roleEnum)[keyof typeof roleEnum] } | null;
  let authSpy: { session: () => typeof sessionSpy };
  let createUrlTreeSpy: jasmine.Spy;
  let routerSpy: { createUrlTree: typeof createUrlTreeSpy };

  beforeEach(() => {
    sessionSpy = null;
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

  const runGuard = () =>
    TestBed.runInInjectionContext(() => guestGuard(null as any, null as any));

  it('should allow access when not logged in', () => {
    expect(runGuard()).toBeTrue();
    expect(createUrlTreeSpy).not.toHaveBeenCalled();
  });

  it('redirects to the session role home via UrlTree when logged in', () => {
    sessionSpy = { token: 'tok', role: roleEnum.RESPONSIBLE };
    const result = runGuard();
    expect(result).toEqual('//responsavel/adicionar-anotacoes' as unknown as UrlTree);
    expect(createUrlTreeSpy).toHaveBeenCalledWith(['/responsavel/adicionar-anotacoes']);
  });
});