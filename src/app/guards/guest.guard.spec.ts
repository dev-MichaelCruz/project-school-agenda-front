import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { guestGuard } from './guest.guard';
import { AuthService } from '../services/auth.service';

describe('guestGuard', () => {
  let authSpy: { isLoggedIn: () => boolean };
  let navigateSpy: jasmine.Spy;

  beforeEach(() => {
    navigateSpy = jasmine.createSpy('navigate').and.resolveTo(true);
    authSpy = { isLoggedIn: () => false };

    TestBed.configureTestingModule({
      providers: [
        { provide: AuthService, useValue: authSpy },
        { provide: Router, useValue: { navigate: navigateSpy } },
        provideZonelessChangeDetection(),
      ],
    });
  });

  const runGuard = () =>
    TestBed.runInInjectionContext(() => guestGuard(null as any, null as any));

  it('should allow access when not logged in', () => {
    expect(runGuard()).toBeTrue();
    expect(navigateSpy).not.toHaveBeenCalled();
  });

  it('should redirect to cadastrar-familia when logged in', () => {
    authSpy.isLoggedIn = () => true;
    expect(runGuard()).toBeFalse();
    expect(navigateSpy).toHaveBeenCalledWith(['/cadastrar-familia']);
  });
});