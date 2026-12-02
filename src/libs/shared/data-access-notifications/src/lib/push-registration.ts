import { inject, Injectable, signal } from '@angular/core';
import { SwPush } from '@angular/service-worker';
import { PushService as PushApi } from '@field-service/shared/data-access-api';
import { firstValueFrom } from 'rxjs';

/**
 * Whether this browser will show notifications while the app is closed:
 * - `unsupported`: no service worker (an old browser, or a development build)
 * - `blocked`: the user refused notifications in the browser settings
 * - `off`: possible, but not turned on yet
 * - `on`: this device is registered on the server
 *
 * עברית: האם הדפדפן הזה יציג התראות כשהאפליקציה סגורה:
 * unsupported - אין service worker (דפדפן ישן, או build של פיתוח); blocked - המשתמש חסם התראות בהגדרות הדפדפן;
 * off - אפשרי, אבל עוד לא הופעל; on - המכשיר הזה רשום בשרת.
 */
export type PushStatus = 'unsupported' | 'blocked' | 'off' | 'on';

/**
 * Registers this browser for Web Push, the notification channel that works when the app is closed.
 * Used by both apps: the dispatcher must hear about a new event, the technician about a new assignment.
 *
 * עברית: רושם את הדפדפן הזה ל-Web Push, ערוץ ההתראות שעובד כשהאפליקציה סגורה.
 * משמש את שתי האפליקציות: הסדרן חייב לדעת על אירוע חדש, והטכנאי על הקצאה חדשה.
 */
@Injectable({ providedIn: 'root' })
export class PushRegistration {
  private readonly swPush = inject(SwPush);
  private readonly api = inject(PushApi);

  readonly status = signal<PushStatus>(this.swPush.isEnabled ? 'off' : 'unsupported');

  constructor() {
    if (!this.swPush.isEnabled) return;

    // The browser remembers the subscription between visits.
    // עברית: הדפדפן זוכר את המנוי (subscription) בין ביקורים.
    this.swPush.subscription.subscribe((subscription) => {
      this.status.set(subscription ? 'on' : this.blockedOrOff());
    });
  }

  /**
   * Asks the browser for permission, subscribes, and stores the subscription on the server.
   * עברית: מבקש הרשאה מהדפדפן, נרשם, ושומר את המנוי בשרת.
   */
  async enable(): Promise<void> {
    try {
      const { publicKey } = await firstValueFrom(this.api.getPushPublicKey());
      const subscription = await this.swPush.requestSubscription({ serverPublicKey: publicKey });
      const { endpoint, keys } = subscription.toJSON();

      await firstValueFrom(
        this.api.savePushSubscription({
          endpoint: endpoint ?? '',
          keys: { p256dh: keys?.['p256dh'] ?? '', auth: keys?.['auth'] ?? '' },
          deviceName: deviceName(),
        }),
      );
    } catch {
      // The user dismissed or refused the browser's permission prompt.
      // עברית: המשתמש סגר או דחה את בקשת ההרשאה של הדפדפן.
      this.status.set(this.blockedOrOff());
    }
  }

  /**
   * Removes the subscription from the server and from the browser, for example on sign-out.
   * עברית: מסיר את המנוי מהשרת ומהדפדפן, למשל ביציאה מהמערכת.
   */
  async disable(): Promise<void> {
    if (this.status() !== 'on') return;

    const subscription = await firstValueFrom(this.swPush.subscription);
    if (subscription) await firstValueFrom(this.api.removePushSubscription({ endpoint: subscription.endpoint }));
    await this.swPush.unsubscribe();
  }

  private blockedOrOff(): PushStatus {
    return Notification.permission === 'denied' ? 'blocked' : 'off';
  }
}

/**
 * A short name for this device, shown to the dispatcher on the technicians dashboard.
 * עברית: שם קצר למכשיר הזה, שמוצג לסדרן בלוח הטכנאים.
 */
function deviceName(): string {
  const agent = navigator.userAgent;
  if (/android/i.test(agent)) return 'אנדרואיד';
  if (/iphone|ipad/i.test(agent)) return 'אייפון';
  if (/windows/i.test(agent)) return 'Windows';
  if (/mac/i.test(agent)) return 'Mac';
  return 'דפדפן';
}
