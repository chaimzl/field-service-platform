import type { NotificationKind } from '@field-service/shared/api-models';
import type { NotificationTarget } from '@field-service/shared/data-access-notifications';

/**
 * Notifications about an event that is no longer (or not yet) in the technician's own list.
 * עברית: התראות על אירוע שכבר אינו (או שעדיין אינו) ברשימה של הטכנאי עצמו.
 */
const LEADS_TO_UNASSIGNED: NotificationKind[] = ['assignmentRequestRejected'];
const LEADS_TO_MY_EVENTS: NotificationKind[] = ['eventTransferredAway'];

/**
 * Where a notification leads in the technician app.
 * עברית: לאן מובילה התראה באפליקציית הטכנאי.
 */
export const technicianNotificationTarget: NotificationTarget = ({ kind, eventId }) => {
  if (LEADS_TO_UNASSIGNED.includes(kind)) return ['/unassigned'];
  if (LEADS_TO_MY_EVENTS.includes(kind) || !eventId) return ['/events'];
  return ['/events', eventId];
};
