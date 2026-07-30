import { HttpInterceptorFn } from '@angular/common/http';
import { environment } from '../../../environments/environment';

/**
 * Agrega el header x-api-key a toda solicitud dirigida al backend Express
 * (apiUrl), que ahora exige esa clave para /api/leads, /api/habitaciones y
 * /api/stats (ver middleware/auth.js en el backend).
 */
export const apiKeyInterceptor: HttpInterceptorFn = (req, next) => {
  if (!req.url.startsWith(environment.apiUrl)) return next(req);

  const cloned = req.clone({
    setHeaders: { 'x-api-key': environment.apiKey },
  });
  return next(cloned);
};
