import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from '../services/auth.service';
import { homeRouteForRole } from '../routing/role-redirect';

/** Rotas de login não devem ser acessadas com sessão ativa. */
export const guestGuard: CanActivateFn = () => {
  const auth = inject(AuthService);
  const router = inject(Router);

  const session = auth.session();
  if (session) {
    return router.createUrlTree([homeRouteForRole(session.role)]);
  }

  return true;
};