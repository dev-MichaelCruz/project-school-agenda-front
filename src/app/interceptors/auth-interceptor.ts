import { HttpInterceptorFn } from '@angular/common/http';
import { loadSession } from '../services/session-storage';
import { api_service } from '../services/base-url';

/** Só injeta token em requisições dirigidas à API da aplicação. */
export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const token = req.url.startsWith(api_service) ? loadSession()?.token : undefined;

  if (token) {
    req = req.clone({
      setHeaders: {
        Authorization: `Bearer ${token}`,
      },
    });
  }

  return next(req);
};
