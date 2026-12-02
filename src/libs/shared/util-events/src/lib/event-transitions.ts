import type { EventStatus, FieldEvent, User } from '@field-service/shared/api-models';

/**
 * Who may make a status change.
 * עברית: מי רשאי לבצע שינוי סטטוס.
 */
type Actor = 'dispatcher' | 'assignee' | 'dispatcherOrAssignee';

/**
 * The event state machine: from -> to -> who may make the move.
 * A move that is not listed does not exist. Assigning and transferring are separate commands.
 *
 * The server enforces the same table; the client uses it only to decide which buttons to show.
 *
 * עברית: מכונת המצבים (state machine) של אירוע: ממצב -> למצב -> מי רשאי לבצע את המעבר.
 * מעבר שאינו רשום לא קיים. הקצאה (assign) והעברה (transfer) הן פקודות נפרדות.
 * השרת אוכף את אותה טבלה; הלקוח משתמש בה רק כדי להחליט אילו כפתורים להציג.
 */
const TRANSITIONS: Partial<Record<EventStatus, Partial<Record<EventStatus, Actor>>>> = {
  new: { cancelled: 'dispatcher' },
  assigned: { inProgress: 'assignee', cancelled: 'dispatcher' },
  inProgress: { waitingForInfo: 'assignee', done: 'dispatcherOrAssignee', cancelled: 'dispatcher' },
  waitingForInfo: { inProgress: 'assignee', cancelled: 'dispatcher' },
};

type EventForRules = Pick<FieldEvent, 'status' | 'assignee'>;

export function canTransition(event: EventForRules, to: EventStatus, user: User): boolean {
  const actor = TRANSITIONS[event.status]?.[to];
  if (!actor) return false;

  const isDispatcher = user.role === 'dispatcher';
  const isAssignee = event.assignee?.id === user.id;

  if (actor === 'dispatcher') return isDispatcher;
  if (actor === 'assignee') return isAssignee;
  return isDispatcher || isAssignee;
}

/**
 * A dispatcher assigns an event that has no technician yet.
 * עברית: סדרן מקצה אירוע שעדיין אין לו טכנאי.
 */
export function canAssign(event: EventForRules, user: User): boolean {
  return user.role === 'dispatcher' && event.status === 'new';
}

/**
 * A dispatcher moves an assigned, still active event to another technician.
 * עברית: סדרן מעביר אירוע מוקצה, שעדיין פעיל, לטכנאי אחר.
 */
export function canTransfer(event: EventForRules, user: User): boolean {
  const assignedAndActive = ['assigned', 'inProgress', 'waitingForInfo'].includes(event.status);
  return user.role === 'dispatcher' && assignedAndActive;
}
