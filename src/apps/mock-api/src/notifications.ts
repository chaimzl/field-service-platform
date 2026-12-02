import { generateVAPIDKeys, sendNotification, setVapidDetails, type PushSubscription } from 'web-push';
import type { NotificationKind, UserNotification } from '@field-service/shared/api-models';
import { isConnected, sendToUsers } from './hub';
import { notFound } from './problem';
import { nextId, state, type MockUser, type StoredNotification } from './state';

/**
 * Fresh keys on every start are fine for a mock: subscriptions are kept in memory too.
 * עברית: מפתחות חדשים בכל הפעלה מתאימים לשרת דמה: גם המנויים (subscriptions) נשמרים בזיכרון בלבד.
 */
const vapidKeys = generateVAPIDKeys();
setVapidDetails('mailto:mock@example.test', vapidKeys.publicKey, vapidKeys.privateKey);

export const pushPublicKey = vapidKeys.publicKey;

export interface NotificationContent {
  kind: NotificationKind;
  eventId: string | null;
  title: string;
  body: string | null;
}

/**
 * How long a connected client has to confirm a notification before it is also sent as Web Push.
 * עברית: כמה זמן יש ללקוח מחובר לאשר קבלת התראה לפני שהיא נשלחת גם כהתראת Push.
 */
const PUSH_DELAY_MS = 5000;

/**
 * The two notification modes of the system. The notification is always stored first.
 * A connected user is told over the hub that it is waiting, and has PUSH_DELAY_MS to confirm it;
 * a user with no open connection gets Web Push at once, if a device is registered.
 *
 * עברית: שני מצבי ההתראה של המערכת. ההתראה תמיד נשמרת קודם.
 * למשתמש מחובר מודיעים דרך ה-hub שהיא ממתינה, ויש לו PUSH_DELAY_MS לאשר אותה;
 * משתמש בלי חיבור פתוח מקבל התראת Push מיד, אם רשום לו מכשיר.
 */
export function notify(userIds: string[], content: NotificationContent): void {
  for (const userId of userIds) {
    const stored: StoredNotification = {
      ...content,
      userId,
      id: nextId('n'),
      createdAt: new Date().toISOString(),
      read: false,
      channel: 'stored',
    };
    state.notifications.unshift(stored);

    if (isConnected(userId)) {
      sendToUsers([userId], 'NotificationAvailable', { notificationId: stored.id });
      setTimeout(() => pushUnlessReceived(stored), PUSH_DELAY_MS);
    } else {
      pushUnlessReceived(stored);
    }
  }
}

/**
 * A notification of this user. Another user's notification is reported as "not found".
 * עברית: התראה של המשתמש הזה. התראה של משתמש אחר מדווחת כ"לא נמצא".
 */
export function findNotification(user: MockUser, notificationId: string): StoredNotification {
  const notification = state.notifications.find((n) => n.id === notificationId && n.userId === user.id);
  if (!notification) throw notFound('Notification');
  return notification;
}

/**
 * The client confirmed that the notification reached its screen, so no Web Push is needed.
 * עברית: הלקוח אישר שההתראה הגיעה למסך שלו, ולכן לא צריך לשלוח אותה כהתראת Push.
 */
export function markReceived(user: MockUser, notificationId: string): void {
  const notification = findNotification(user, notificationId);
  if (notification.channel === 'stored') notification.channel = 'live';
}

function pushUnlessReceived(notification: StoredNotification): void {
  if (notification.channel !== 'stored') return;

  const subscriptions = state.pushSubscriptions.filter((s) => s.userId === notification.userId);
  if (subscriptions.length === 0) return;

  notification.channel = 'push';
  subscriptions.forEach((subscription) => sendPush(subscription, notification));
}

export function toNotification({ userId: _userId, ...notification }: StoredNotification): UserNotification {
  return notification;
}

function sendPush(subscription: PushSubscription, notification: StoredNotification): void {
  // The payload shape is the one the Angular service worker shows without any app code running.
  // עברית: מבנה ה-payload הוא זה שה-service worker של Angular מציג בלי שקוד האפליקציה רץ.
  const payload = JSON.stringify({
    notification: {
      title: notification.title,
      body: notification.body ?? '',
      tag: notification.id,
      data: { onActionClick: { default: { operation: 'navigateLastFocusedOrOpen', url: openUrl(notification) } } },
    },
  });

  sendNotification(subscription, payload).catch((error) => {
    console.warn(`Push to ${notification.userId} failed:`, error.statusCode ?? error.message);
  });
}

/**
 * The client decides which screen this leads to; the server only says what the notification is about.
 * The address is relative, so it opens inside the client the browser was registered from.
 * עברית: הלקוח מחליט לאיזה מסך זה מוביל; השרת רק אומר על מה ההתראה.
 * הכתובת יחסית, ולכן היא נפתחת בתוך הלקוח שממנו הדפדפן נרשם.
 */
function openUrl(notification: StoredNotification): string {
  const query = new URLSearchParams({ kind: notification.kind });
  if (notification.eventId) query.set('eventId', notification.eventId);
  return `notifications/open?${query}`;
}
