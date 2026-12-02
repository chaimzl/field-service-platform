import { computed, inject, Injectable, signal } from '@angular/core';
import type { User } from '@field-service/shared/api-models';
import { APP_ROLE } from './auth.config';

/**
 * Remembers who is signed in to this app.
 *
 * The session itself is a cookie that the server sets and scripts cannot read. What is kept here,
 * in localStorage, is only the user's name and role, so the app can open without a call to the
 * server (the technician app must open without reception). It is not a credential: when the
 * cookie is missing or expired the server answers 401 and the app returns to the login page.
 * Both apps are served from one origin and share localStorage, so each keeps its own entry.
 *
 * עברית: זוכר מי מחובר לאפליקציה הזו.
 *
 * הסשן (session) עצמו הוא cookie שהשרת קובע וסקריפטים לא יכולים לקרוא. מה שנשמר כאן, ב-localStorage,
 * הוא רק השם והתפקיד של המשתמש, כדי שהאפליקציה תוכל להיפתח בלי קריאה לשרת (אפליקציית הטכנאי חייבת
 * להיפתח בלי קליטה). זה לא אמצעי זיהוי: כשה-cookie חסר או פג, השרת עונה 401 והאפליקציה חוזרת למסך הכניסה.
 * שתי האפליקציות מוגשות מאותו origin וחולקות localStorage, ולכן כל אחת שומרת רשומה משלה.
 */
@Injectable({ providedIn: 'root' })
export class AuthStore {
  private readonly storageKey = `field-service.user.${inject(APP_ROLE)}`;
  private readonly signedInUser = signal<User | null>(this.readStoredUser());

  readonly user = this.signedInUser.asReadonly();
  readonly isSignedIn = computed(() => this.signedInUser() !== null);

  signIn(user: User): void {
    localStorage.setItem(this.storageKey, JSON.stringify(user));
    this.signedInUser.set(user);
  }

  /**
   * Forgets the user on this device. Ending the session on the server is a separate call (`logout`).
   * עברית: שוכח את המשתמש במכשיר הזה. סיום הסשן בשרת הוא קריאה נפרדת (logout).
   */
  signOut(): void {
    localStorage.removeItem(this.storageKey);
    this.signedInUser.set(null);
  }

  private readStoredUser(): User | null {
    try {
      return JSON.parse(localStorage.getItem(this.storageKey) ?? 'null');
    } catch {
      return null;
    }
  }
}
