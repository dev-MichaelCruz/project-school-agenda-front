import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { catchError } from 'rxjs';

/**
 * Ponto único de log de erros HTTP. Os componentes devem tratar o erro
 * exibido ao usuário (ex.: modal de aviso) sem precisar logar novamente.
 */
export const errorInterceptor: HttpInterceptorFn = (req, next) => {
  return next(req).pipe(
    catchError((error: unknown) => {
      if (error instanceof HttpErrorResponse) {
        console.error(
          `HTTP ${error.status} em ${req.method} ${req.url}:`,
          error.message,
        );
      }
      throw error;
    }),
  );
};