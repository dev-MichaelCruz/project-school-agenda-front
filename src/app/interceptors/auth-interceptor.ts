import { HttpInterceptorFn } from '@angular/common/http';
import { loadSession } from '../services/session-storage';

export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const token = loadSession()?.token;

  if (token) {
    req = req.clone({
      setHeaders: {
        Authorization: `Bearer ${token}`,
      },
    });
  }

  return next(req);
};
