import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { logoutGuard } from './logout.guard';
import { AuthService } from '../services/auth.service';

describe('logoutGuard', () => {
  let authSpy: { logout: jasmine.Spy };
  let navigateSpy: jasmine.Spy;

  beforeEach(() => {
    navigateSpy = jasmine.createSpy('navigate').and.resolveTo(true);
    authSpy = { logout: jasmine.createSpy('logout') };

    TestBed.configureTestingModule({
      providers: [
        { provide: AuthService, useValue: authSpy },
        { provide: Router, useValue: { navigate: navigateSpy } },
        provideZonelessChangeDetection(),
      ],
    });
  });

  const runGuard = () =>
    TestBed.runInInjectionContext(() => logoutGuard(null as any, null as any));

  it('should logout and navigate to login', () => {
    expect(runGuard()).toBeFalse();
    expect(authSpy.logout).toHaveBeenCalled();
    expect(navigateSpy).toHaveBeenCalledWith(['/login']);
  });
});