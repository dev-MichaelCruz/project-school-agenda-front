import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRouteSnapshot, Router } from '@angular/router';
import { authGuard } from './auth.guard';
import { AuthService } from '../services/auth.service';
import { roleEnum } from '../types/role';

describe('authGuard', () => {
  let authSpy: { isLoggedIn: () => boolean; role: () => string | null };
  let navigateSpy: jasmine.Spy;
  let routerSpy: { navigate: typeof navigateSpy };

  beforeEach(() => {
    navigateSpy = jasmine.createSpy('navigate').and.resolveTo(true);
    routerSpy = { navigate: navigateSpy as any };
    authSpy = { isLoggedIn: () => true, role: () => roleEnum.DIRECTOR };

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

  it('should redirect to login when not logged in', () => {
    authSpy.isLoggedIn = () => false;
    expect(runGuard()).toBeFalse();
    expect(navigateSpy).toHaveBeenCalledWith(['/login']);
  });

  it('should allow access when logged in without required role', () => {
    expect(runGuard()).toBeTrue();
    expect(navigateSpy).not.toHaveBeenCalled();
  });

  it('should allow access when logged in with matching role', () => {
    expect(runGuard({ role: roleEnum.DIRECTOR })).toBeTrue();
    expect(navigateSpy).not.toHaveBeenCalled();
  });

  it('should redirect to login when required role does not match', () => {
    expect(runGuard({ role: roleEnum.TEACHER })).toBeFalse();
    expect(navigateSpy).toHaveBeenCalledWith(['/login']);
  });
});