import type { EventStatus, FieldEvent } from '@field-service/shared/api-models';

export const STATUS_LABELS: Record<EventStatus, string> = {
  new: 'חדש',
  assigned: 'מוקצה',
  inProgress: 'בטיפול',
  waitingForInfo: 'ממתין למידע',
  done: 'הושלם',
  cancelled: 'בוטל',
};

/**
 * Statuses of an event that still needs work. `done` and `cancelled` are final.
 * עברית: הסטטוסים של אירוע שעדיין דורש טיפול. done ו-cancelled הם סופיים.
 */
export const ACTIVE_STATUSES: readonly EventStatus[] = ['new', 'assigned', 'inProgress', 'waitingForInfo'];

export function isActive(event: Pick<FieldEvent, 'status'>): boolean {
  return ACTIVE_STATUSES.includes(event.status);
}

/**
 * Queue order: priority events first, then the newest.
 * עברית: סדר התור (queue): אירועים בעדיפות ראשונים, ואחריהם החדשים ביותר.
 */
export function byPriorityThenNewest(a: FieldEvent, b: FieldEvent): number {
  if (a.priority !== b.priority) return a.priority ? -1 : 1;
  return b.createdAt.localeCompare(a.createdAt);
}
