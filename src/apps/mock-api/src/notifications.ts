import { generateVAPIDKeys, sendNotification, setVapidDetails, type PushSubscription } from 'web-push';
import type { NotificationChannel, NotificationKind, UserNotification } from '@field-service/shared/api-models';
import { isConnected, sendToUsers } from './hub';
import { nextId, state, type StoredNotification } from './state';

/** Fresh keys on every start are fine for a mock: subscriptions are kept in memory too. */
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
 * The two notification modes of the system:
 * a connected user gets the notification over the hub; a user with no open connection
 * gets a Web Push message if a device is registered. It is stored in both cases.
 */
export function notify(userIds: string[], content: NotificationContent): void {
  for (const userId of userIds) {
    const subscriptions = state.pushSubscriptions.filter((s) => s.userId === userId);
    const channel: NotificationChannel = isConnected(userId) ? 'live' : subscriptions.length ? 'push' : 'stored';

    const stored: StoredNotification = {
      ...content,
      userId,
      id: nextId('n'),
      createdAt: new Date().toISOString(),
      read: false,
      channel,
    };
    state.notifications.unshift(stored);

    if (channel === 'live') sendToUsers([userId], 'NotificationReceived', toNotification(stored));
    if (channel === 'push') subscriptions.forEach((subscription) => sendPush(subscription, stored));
  }
}

export function toNotification({ userId: _userId, ...notification }: StoredNotification): UserNotification {
  return notification;
}

function sendPush(subscription: PushSubscription, notification: StoredNotification): void {
  // The payload shape is the one the Angular service worker shows without any app code running.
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

/** The client decides which screen this leads to; the server only says what the notification is about. */
function openUrl(notification: StoredNotification): string {
  const query = new URLSearchParams({ kind: notification.kind });
  if (notification.eventId) query.set('eventId', notification.eventId);
  return `/notifications/open?${query}`;
}
