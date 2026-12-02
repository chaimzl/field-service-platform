import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { catchError, throwError } from 'rxjs';
import { LOGIN_URL } from './auth.config';
import { AuthStore } from './auth.store';

/**
 * Adds the bearer token to API calls. When the server answers 401 for a signed-in user
 * (the token expired or was revoked), the session is cleared and the login page opens.
 *
 * עברית: מוסיף את ה-bearer token לקריאות ה-API. כשהשרת עונה 401 למשתמש מחובר
 * (ה-token פג או בוטל), הסשן (session) נמחק ומסך הכניסה נפתח.
 */
export const authInterceptor: HttpInterceptorFn = (request, next) => {
  const auth = inject(AuthStore);
  const router = inject(Router);

  const token = auth.accessToken();
  const authorized = token ? request.clone({ setHeaders: { Authorization: `Bearer ${token}` } }) : request;

  return next(authorized).pipe(
    catchError((error: unknown) => {
      const sessionRejected = error instanceof HttpErrorResponse && error.status === 401 && token !== null;
      if (sessionRejected) {
        auth.signOut();
        void router.navigateByUrl(LOGIN_URL);
      }
      return throwError(() => error);
    }),
  );
};
