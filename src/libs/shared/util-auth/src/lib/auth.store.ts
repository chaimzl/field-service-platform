import { computed, Injectable, signal } from '@angular/core';
import type { LoginResponse } from '@field-service/shared/api-models';

const STORAGE_KEY = 'field-service.session';

/**
 * Holds the signed-in session (token + user) and keeps it in localStorage,
 * so a page reload or reopening the PWA does not ask for a password again.
 *
 * עברית: מחזיק את הסשן (session) של המשתמש המחובר (token ומשתמש) ושומר אותו ב-localStorage,
 * כדי שרענון העמוד או פתיחה מחדש של ה-PWA לא יבקשו סיסמה שוב.
 */
@Injectable({ providedIn: 'root' })
export class AuthStore {
  private readonly session = signal<LoginResponse | null>(readStoredSession());

  readonly user = computed(() => this.session()?.user ?? null);
  readonly accessToken = computed(() => this.session()?.accessToken ?? null);
  readonly isSignedIn = computed(() => this.session() !== null);

  signIn(session: LoginResponse): void {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(session));
    this.session.set(session);
  }

  signOut(): void {
    localStorage.removeItem(STORAGE_KEY);
    this.session.set(null);
  }
}

function readStoredSession(): LoginResponse | null {
  try {
    const session: LoginResponse | null = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null');
    const stillValid = session !== null && new Date(session.expiresAt).getTime() > Date.now();
    return stillValid ? session : null;
  } catch {
    return null;
  }
}
