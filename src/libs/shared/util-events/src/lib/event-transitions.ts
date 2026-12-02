import type { EventStatus, FieldEvent, User } from '@field-service/shared/api-models';

/** Who may make a status change. */
type Actor = 'dispatcher' | 'assignee' | 'dispatcherOrAssignee';

/**
 * The event state machine: from -> to -> who may make the move.
 * A move that is not listed does not exist. Assigning and transferring are separate commands.
 *
 * The server enforces the same table; the client uses it only to decide which buttons to show.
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

/** A dispatcher assigns an event that has no technician yet. */
export function canAssign(event: EventForRules, user: User): boolean {
  return user.role === 'dispatcher' && event.status === 'new';
}

/** A dispatcher moves an assigned, still active event to another technician. */
export function canTransfer(event: EventForRules, user: User): boolean {
  const assignedAndActive = ['assigned', 'inProgress', 'waitingForInfo'].includes(event.status);
  return user.role === 'dispatcher' && assignedAndActive;
}
