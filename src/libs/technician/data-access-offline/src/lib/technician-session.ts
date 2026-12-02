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
   * Signs out and leaves nothing of this technician on the device.
   * Changes that are still waiting are sent first; without reception they are lost, like the rest of the copy.
   * Without reception the server is also not told, and the session cookie stays until it expires.
   *
   * עברית: מוציא מהמערכת ולא משאיר במכשיר דבר של הטכנאי הזה.
   * שינויים שעדיין ממתינים נשלחים קודם; בלי קליטה הם אובדים, כמו שאר העותק.
   * בלי קליטה גם השרת לא מקבל הודעה, וה-cookie של הסשן נשאר עד שהוא פג.
   */
  async signOut(): Promise<void> {
    await this.sync.sync();
    await this.push.disable();
    await this.realtime.disconnect();
    await this.db.clearUserData();
    await firstValueFrom(this.authApi.logout()).catch(() => undefined);

    this.auth.signOut();
    void this.router.navigateByUrl(LOGIN_URL);
  }
}
