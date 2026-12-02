import { inject, InjectionToken } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import type { NotificationKind } from '@field-service/shared/api-models';

/** What a notification is about: enough to decide which screen it should open. */
export interface NotificationSubject {
  kind: NotificationKind;
  eventId?: string | null;
}

/**
 * Each app decides where a notification leads: the router commands of the screen to open,
 * or null when the notification has no screen of its own. Provide it in the app config.
 */
export type NotificationTarget = (subject: NotificationSubject) => string[] | null;

export const NOTIFICATION_TARGET = new InjectionToken<NotificationTarget>('NOTIFICATION_TARGET');

/** The URL a push notification opens. The app then redirects to the screen it chose for that notification. */
export const OPEN_NOTIFICATION_PATH = 'notifications/open';

/**
 * Handles a click on a push notification. The service worker opens
 * `/notifications/open?kind=...&eventId=...`; this guard sends the user to the app's target for it.
 * Add it to each app as: `{ path: OPEN_NOTIFICATION_PATH, canActivate: [openNotificationGuard], children: [] }`.
 */
export const openNotificationGuard: CanActivateFn = (route) => {
  const router = inject(Router);
  const target = inject(NOTIFICATION_TARGET)({
    kind: route.queryParamMap.get('kind') as NotificationKind,
    eventId: route.queryParamMap.get('eventId'),
  });
  return target ? router.createUrlTree(target) : router.parseUrl('/');
};
