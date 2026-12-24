import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRouteSnapshot, Router, RouterStateSnapshot, UrlTree } from '@angular/router';
import { guestGuard } from './guest.guard';
import { AuthService } from '../services/auth.service';
import { roleEnum } from '../types/role';

describe('guestGuard', () => {
  type Session = { token: string; role: (typeof roleEnum)[keyof typeof roleEnum] } | null;
  let sessionSpy: Session;
  let authSpy: { session: () => Session };
  let createUrlTreeSpy: jasmine.Spy;
  let routerSpy: { createUrlTree: jasmine.Spy };

  beforeEach(() => {
    sessionSpy = null;
    authSpy = { session: () => sessionSpy };
    createUrlTreeSpy = jasmine
      .createSpy('createUrlTree')
      .and.callFake((segments: string[]) => `/${segments.join('/')}` as unknown as UrlTree);
    routerSpy = { createUrlTree: createUrlTreeSpy };

    TestBed.configureTestingModule({
      providers: [
        { provide: AuthService, useValue: authSpy },
        { provide: Router, useValue: routerSpy },
        provideZonelessChangeDetection(),
      ],
    });
  });

  const runGuard = () =>
    TestBed.runInInjectionContext(() =>
      guestGuard(
        null as unknown as ActivatedRouteSnapshot,
        null as unknown as RouterStateSnapshot,
      ),
    );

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