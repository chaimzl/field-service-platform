import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { APP_ROLE, LOGIN_URL } from './auth.config';
import { AuthStore } from './auth.store';

/**
 * Lets in only a signed-in user with the role this app is for; everyone else goes to the login page.
 * עברית: מכניס רק משתמש מחובר שהתפקיד שלו מתאים לאפליקציה הזו; כל השאר מופנים למסך הכניסה.
 */
export const signedInGuard: CanActivateFn = () => {
  const user = inject(AuthStore).user();
  const hasAccess = user?.role === inject(APP_ROLE);
  return hasAccess || inject(Router).parseUrl(LOGIN_URL);
};

/**
 * Keeps a signed-in user away from the login page.
 * עברית: מרחיק משתמש מחובר ממסך הכניסה.
 */
export const signedOutGuard: CanActivateFn = () => {
  return !inject(AuthStore).isSignedIn() || inject(Router).parseUrl('/');
};
