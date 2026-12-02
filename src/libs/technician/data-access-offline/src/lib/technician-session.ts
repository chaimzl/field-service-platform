import { inject, Injectable } from '@angular/core';
import { Router } from '@angular/router';
import { AuthService, RealtimeService } from '@field-service/shared/data-access-api';
import { NotificationsStore, PushRegistration } from '@field-service/shared/data-access-notifications';
import { AuthStore, LOGIN_URL } from '@field-service/shared/util-auth';
import { firstValueFrom } from 'rxjs';
import { TechnicianDb } from './db/technician-db';
import { SyncEngine } from './sync-engine/sync-engine';

/**
 * Starts and ends the technician's working session: the local copy, the sync and the live connection.
 * עברית: מתחיל ומסיים את סשן העבודה (session) של הטכנאי: העותק המקומי, הסנכרון והחיבור החי.
 */
@Injectable({ providedIn: 'root' })
export class TechnicianSession {
  private readonly auth = inject(AuthStore);
  private readonly authApi = inject(AuthService);
  private readonly db = inject(TechnicianDb);
  private readonly sync = inject(SyncEngine);
  private readonly realtime = inject(RealtimeService);
  private readonly notifications = inject(NotificationsStore);
  private readonly push = inject(PushRegistration);
  private readonly router = inject(Router);

  /**
   * Called when the signed-in part of the app opens.
   * עברית: נקרא כשהחלק של האפליקציה שדורש כניסה נפתח.
   */
  async start(): Promise<void> {
    const user = this.auth.user();
    if (!user) return;

    await this.db.prepareFor(user.id);
    void this.sync.sync();
    this.notifications.load();
    void this.realtime.connect();
  }

  /**
   * Tries to send what is waiting, and returns how many changes are still on this device only.
   * The screen calls it before a sign-out, and asks the technician when the answer is not zero.
   * עברית: מנסה לשלוח את מה שממתין, ומחזיר כמה שינויים עדיין נמצאים רק במכשיר הזה.
   * המסך קורא לזה לפני יציאה, ושואל את הטכנאי כשהתשובה אינה אפס.
   */
  async sendWaitingChanges(): Promise<number> {
    await this.sync.sync();
    return this.db.outbox.count();
  }

  /**
   * Signs out and leaves nothing of this technician on the device.
   * Changes that are still waiting are erased with the rest of the copy, so the screen confirms
   * with the technician first (see sendWaitingChanges).
   * Without reception the server is also not told, and the session cookie stays until it expires.
   *
   * עברית: מוציא מהמערכת ולא משאיר במכשיר דבר של הטכנאי הזה.
   * שינויים שעדיין ממתינים נמחקים עם שאר העותק, ולכן המסך מבקש קודם אישור מהטכנאי
   * (ראו sendWaitingChanges).
   * בלי קליטה גם השרת לא מקבל הודעה, וה-cookie של הסשן נשאר עד שהוא פג.
   */
  async signOut(): Promise<void> {
    await this.push.disable();
    await this.realtime.disconnect();
    await this.db.clearUserData();
    await firstValueFrom(this.authApi.logout()).catch(() => undefined);

    this.auth.signOut();
    void this.router.navigateByUrl(LOGIN_URL);
  }
}
