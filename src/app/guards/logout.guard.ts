import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from '../services/auth.service';

/** Encerra a sessão e volta ao login, sem depender de estado anterior. */
export const logoutGuard: CanActivateFn = () => {
  const auth = inject(AuthService);
  const router = inject(Router);

  auth.logout();

  return router.createUrlTree(['/login']);
};
