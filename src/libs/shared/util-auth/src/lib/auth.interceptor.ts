import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { catchError, throwError } from 'rxjs';
import { LOGIN_URL } from './auth.config';
import { AuthStore } from './auth.store';

/**
 * Notices that the session ended. The browser sends the session cookie on its own, so there is
 * nothing to add to a request; but when the server answers 401 to a signed-in user (the cookie
 * expired), the user is forgotten and the login page opens.
 *
 * עברית: מזהה שהסשן (session) הסתיים. הדפדפן שולח את ה-cookie של הסשן מעצמו, כך שאין מה להוסיף לבקשה;
 * אבל כשהשרת עונה 401 למשתמש מחובר (ה-cookie פג), המשתמש נשכח ומסך הכניסה נפתח.
 */
export const authInterceptor: HttpInterceptorFn = (request, next) => {
  const auth = inject(AuthStore);
  const router = inject(Router);

  return next(request).pipe(
    catchError((error: unknown) => {
      const sessionEnded = error instanceof HttpErrorResponse && error.status === 401 && auth.isSignedIn();
      if (sessionEnded) {
        auth.signOut();
        void router.navigateByUrl(LOGIN_URL);
      }
      return throwError(() => error);
    }),
  );
};
