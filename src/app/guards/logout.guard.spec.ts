import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, UrlTree } from '@angular/router';
import { logoutGuard } from './logout.guard';
import { AuthService } from '../services/auth.service';

describe('logoutGuard', () => {
  let authSpy: { logout: jasmine.Spy };
  let createUrlTreeSpy: jasmine.Spy;

  beforeEach(() => {
    createUrlTreeSpy = jasmine
      .createSpy('createUrlTree')
      .and.callFake((segments: string[]) => `/${segments.join('/')}` as unknown as UrlTree);
    authSpy = { logout: jasmine.createSpy('logout') };

    TestBed.configureTestingModule({
      providers: [
        { provide: AuthService, useValue: authSpy },
        { provide: Router, useValue: { createUrlTree: createUrlTreeSpy as any } },
        provideZonelessChangeDetection(),
      ],
    });
  });

  const runGuard = () =>
    TestBed.runInInjectionContext(() => logoutGuard(null as any, null as any));

  it('should logout and redirect to login via UrlTree', () => {
    const result = runGuard();
    expect(authSpy.logout).toHaveBeenCalled();
    expect(result).toEqual('//login' as unknown as UrlTree);
    expect(createUrlTreeSpy).toHaveBeenCalledWith(['/login']);
  });
});