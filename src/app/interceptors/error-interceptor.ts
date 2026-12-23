import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { catchError } from 'rxjs';
import { AuthService } from '../services/auth.service';
import { SessionEvents } from '../services/session-events';
import { api_service } from '../services/base-url';
import { currentSessionToken } from '../services/session-storage';

/** Extrai o token Bearer presente na request, se houver. */
function bearerToken(req: { headers: { get(name: string): string | null } }): string | null {
  const header = req.headers.get('Authorization');
  return header?.startsWith('Bearer ') ? header.slice('Bearer '.length) : null;
}

/**
 * Ponto único de log de erros HTTP e de tratamento de 401/sessão expirada:
 * encerra a sessão (invalidando caches de domínio), notifica SessionEvents
 * e redireciona ao login. Atua apenas sobre requisições da API e ignora 401
 * de sessões anteriores (token da request ≠ token da sessão atual).
 */
export const errorInterceptor: HttpInterceptorFn = (req, next) => {
  const router = inject(Router);
  const auth = inject(AuthService);
  const sessionEvents = inject(SessionEvents);

  return next(req).pipe(
    catchError((error: unknown) => {
      if (error instanceof HttpErrorResponse && req.url.startsWith(api_service)) {
        console.error(
          `HTTP ${error.status} em ${req.method} ${req.url}:`,
          error.message,
        );

        const currentToken = currentSessionToken();
        const requestToken = bearerToken(req);

        const isStaleSession =
          requestToken !== null && currentToken !== null && requestToken !== currentToken;

        if (error.status === 401 && auth.isLoggedIn() && !isStaleSession) {
          auth.logout();
          sessionEvents.emitExpired();
          router.navigate(['/login']);
        }
      }
      throw error;
    }),
  );
};