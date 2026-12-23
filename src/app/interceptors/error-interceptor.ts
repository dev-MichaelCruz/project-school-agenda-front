import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { catchError } from 'rxjs';
import { AuthService } from '../services/auth.service';
import { SessionEvents } from '../services/session-events';
/**
 * Ponto único de log de erros HTTP e de tratamento de 401/sessão expirada:
 * encerra a sessão (invalidando caches de domínio), notifica SessionEvents
 * e redireciona ao login. Os componentes podem ouvir SessionEvents para
 * exibir mensagens sem precisar logar novamente.
 */
export const errorInterceptor: HttpInterceptorFn = (req, next) => {
  const router = inject(Router);
  const auth = inject(AuthService);
  const sessionEvents = inject(SessionEvents);

  return next(req).pipe(
    catchError((error: unknown) => {
      if (error instanceof HttpErrorResponse) {
        console.error(
          `HTTP ${error.status} em ${req.method} ${req.url}:`,
          error.message,
        );

        if (error.status === 401 && auth.isLoggedIn()) {
          auth.logout();
          sessionEvents.emitExpired();
          router.navigate(['/login']);
        }
      }
      throw error;
    }),
  );
};