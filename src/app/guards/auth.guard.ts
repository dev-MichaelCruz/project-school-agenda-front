import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from '../services/auth.service';
import { homeRouteForRole } from '../routing/role-redirect';

/**
 * Protege rotas autenticadas e por perfil. Sem sessão válida → /login;
 * perfil divergente → home do perfil logado. Retorna UrlTree para
 * cancelamento atômico da navegação.
 */
export const authGuard: CanActivateFn = (route) => {
  const auth = inject(AuthService);
  const router = inject(Router);

  const session = auth.session();
  if (!session) {
    return router.createUrlTree(['/login']);
  }

  const requiredRole = route.data?.['role'];
  if (requiredRole && requiredRole !== session.role) {
    return router.createUrlTree([homeRouteForRole(session.role)]);
  }

  return true;
};
