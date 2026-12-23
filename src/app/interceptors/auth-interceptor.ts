import { HttpInterceptorFn } from '@angular/common/http';
import { loadSession } from '../services/session-storage';
import { isApiUrl } from '../services/api-scope';

/** Só injeta token em requisições dirigidas à API da aplicação. */
export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const token = isApiUrl(req.url) ? loadSession()?.token : undefined;

  if (token) {
    req = req.clone({
      setHeaders: {
        Authorization: `Bearer ${token}`,
      },
    });
  }

  return next(req);
};
