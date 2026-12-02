import type { NotificationTarget } from '@field-service/shared/data-access-notifications';

/**
 * Where a notification leads in the dispatcher console: the event it is about, or the queue.
 * עברית: לאן מובילה התראה בקונסולת הסדרן: לאירוע שהיא עוסקת בו, או לתור.
 */
export const dispatcherNotificationTarget: NotificationTarget = ({ eventId }) => {
  return eventId ? ['/events', eventId] : ['/events'];
};
