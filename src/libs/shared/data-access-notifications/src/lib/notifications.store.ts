import { computed, inject, Injectable, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import type { UserNotification } from '@field-service/shared/api-models';
import { NotificationsService, RealtimeService } from '@field-service/shared/data-access-api';

const LIVE_TOAST_MS = 8000;

/**
 * The signed-in user's notifications.
 * Loaded from the server and extended in real time; a notification that arrives live
 * is also shown as a toast for a few seconds.
 *
 * The hub only says that a notification is waiting. The store reads it from the server, puts it
 * on the screen, and only then confirms that it was received. Without the confirmation the
 * server sends the notification as Web Push after a short wait - so a read that failed, or a
 * page that closed in the middle, ends in a push and not in a lost notification.
 *
 * עברית: ההתראות של המשתמש המחובר.
 * נטענות מהשרת ומתעדכנות בזמן אמת; התראה שמגיעה בשידור חי
 * מוצגת גם כהודעה קופצת (toast) למשך כמה שניות.
 *
 * ה-hub רק אומר שהתראה ממתינה. ה-store קורא אותה מהשרת, מציג אותה על המסך, ורק אז מאשר
 * שהיא התקבלה. בלי האישור השרת שולח את ההתראה כהתראת Push אחרי המתנה קצרה - כך שקריאה
 * שנכשלה, או דף שנסגר באמצע, מסתיימים ב-Push ולא בהתראה שאבדה.
 */
@Injectable({ providedIn: 'root' })
export class NotificationsStore {
  private readonly api = inject(NotificationsService);
  private readonly realtime = inject(RealtimeService);

  readonly notifications = signal<UserNotification[]>([]);
  readonly unreadCount = computed(() => this.notifications().filter((n) => !n.read).length);

  /**
   * Notifications that just arrived and are on screen as toasts.
   * עברית: התראות שזה עתה הגיעו ומוצגות על המסך כהודעות קופצות (live toasts).
   */
  readonly liveToasts = signal<UserNotification[]>([]);

  constructor() {
    this.realtime
      .on('NotificationAvailable')
      .pipe(takeUntilDestroyed())
      .subscribe(({ notificationId }) => {
        this.api.getNotification(notificationId).subscribe((notification) => {
          this.show(notification);
          this.api.confirmNotificationReceived(notificationId).subscribe();
        });
      });

    // Notifications sent while there was no connection were stored on the server: fetch them.
    // עברית: התראות שנשלחו בזמן שלא היה חיבור נשמרו בשרת: מביאים אותן.
    this.realtime.connected.pipe(takeUntilDestroyed()).subscribe(() => this.load());
  }

  load(): void {
    this.api.listNotifications().subscribe((notifications) => this.notifications.set(notifications));
  }

  markAllRead(): void {
    this.markReadLocally(() => true);
    this.api.markNotificationsRead({ all: true }).subscribe();
  }

  /**
   * Opening an event reads every notification about it.
   * עברית: פתיחת אירוע מסמנת כנקראו את כל ההתראות שעוסקות בו.
   */
  markEventRead(eventId: string): void {
    const ids = this.notifications()
      .filter((n) => n.eventId === eventId && !n.read)
      .map((n) => n.id);
    if (ids.length === 0) return;

    this.markReadLocally((n) => ids.includes(n.id));
    this.api.markNotificationsRead({ ids }).subscribe();
  }

  dismissToast(id: string): void {
    this.liveToasts.update((toasts) => toasts.filter((t) => t.id !== id));
  }

  private show(notification: UserNotification): void {
    this.notifications.update((list) => [notification, ...list.filter((n) => n.id !== notification.id)]);
    this.liveToasts.update((toasts) => [...toasts, notification]);
    setTimeout(() => this.dismissToast(notification.id), LIVE_TOAST_MS);
  }

  private markReadLocally(shouldMark: (notification: UserNotification) => boolean): void {
    this.notifications.update((list) => list.map((n) => (shouldMark(n) ? { ...n, read: true } : n)));
  }
}
