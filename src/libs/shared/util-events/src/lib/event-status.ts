import type { EventStatus, FieldEvent } from '@field-service/shared/api-models';

export const STATUS_LABELS: Record<EventStatus, string> = {
  new: 'חדש',
  assigned: 'מוקצה',
  inProgress: 'בטיפול',
  waitingForInfo: 'ממתין למידע',
  done: 'הושלם',
  cancelled: 'בוטל',
};

/** Statuses of an event that still needs work. `done` and `cancelled` are final. */
export const ACTIVE_STATUSES: readonly EventStatus[] = ['new', 'assigned', 'inProgress', 'waitingForInfo'];

export function isActive(event: Pick<FieldEvent, 'status'>): boolean {
  return ACTIVE_STATUSES.includes(event.status);
}

/** Queue order: priority events first, then the newest. */
export function byPriorityThenNewest(a: FieldEvent, b: FieldEvent): number {
  if (a.priority !== b.priority) return a.priority ? -1 : 1;
  return b.createdAt.localeCompare(a.createdAt);
}
