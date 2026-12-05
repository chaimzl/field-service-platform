import type {
  AssignRequest,
  EventStatus,
  Message,
  StatusChange,
  TransferRequest,
  TransitionRequest,
} from '@field-service/shared/api-models';
import { sendToUsers } from './hub';
import { notify } from './notifications';
import { forbidden, notFound, ProblemError } from './problem';
import { dispatchers, isActive, nextId, state, type MockUser, type StoredEvent } from './state';

type Actor = 'dispatcher' | 'assignee' | 'dispatcherOrAssignee';

/**
 * The state machine: from -> to -> who may make the move. Anything missing is not allowed.
 * עברית: מכונת המצבים (state machine): ממצב -> למצב -> מי רשאי לבצע את המעבר. מה שלא מופיע כאן אסור.
 */
const TRANSITIONS: Partial<Record<EventStatus, Partial<Record<EventStatus, Actor>>>> = {
  new: { cancelled: 'dispatcher' },
  assigned: { inProgress: 'assignee', cancelled: 'dispatcher' },
  inProgress: { waitingForInfo: 'assignee', done: 'dispatcherOrAssignee', cancelled: 'dispatcher' },
  waitingForInfo: { inProgress: 'assignee', cancelled: 'dispatcher' },
};

const STATUS_NAMES: Record<EventStatus, string> = {
  new: 'חדש',
  assigned: 'מוקצה',
  inProgress: 'בטיפול',
  waitingForInfo: 'ממתין למידע',
  done: 'הושלם',
  cancelled: 'בוטל',
};

export function findEvent(eventId: string): StoredEvent {
  const event = state.events.find((e) => e.id === eventId);
  if (!event) throw notFound('Event');
  return event;
}

/**
 * A technician may only read events assigned to them, or unassigned events they could ask for.
 * עברית: טכנאי רשאי לקרוא רק אירועים שהוקצו לו, או אירועים פנויים (unassigned) שהוא יכול לבקש.
 */
export function assertCanView(user: MockUser, event: StoredEvent): void {
  const allowed = user.role === 'dispatcher' || event.assignee?.id === user.id || event.status === 'new';
  if (!allowed) throw notFound('Event');
}

export function assign(user: MockUser, eventId: string, { technicianId, expectedVersion }: AssignRequest): StoredEvent {
  const event = findEvent(eventId);
  requireDispatcher(user);
  requireVersion(event, expectedVersion);
  if (event.status !== 'new') throw new ProblemError(409, 'already_assigned', 'The event is already assigned');

  const technician = findTechnician(technicianId);
  changeStatus(event, 'assigned', user, { assignee: technician });
  giveTo(event, technician);

  publish(event);
  notify([technician.id], {
    kind: 'eventAssigned',
    eventId,
    title: `הוקצה לך: ${event.title}`,
    body: `${event.location.address} · ע״י ${user.name}`,
  });
  return event;
}

export function transfer(user: MockUser, eventId: string, { technicianId, expectedVersion, note }: TransferRequest): StoredEvent {
  const event = findEvent(eventId);
  requireDispatcher(user);
  requireVersion(event, expectedVersion);

  const previous = event.assignee;
  if (!previous || !isActive(event)) throw new ProblemError(409, 'invalid_transition', 'Only an assigned, active event can be transferred');
  if (previous.id === technicianId) throw new ProblemError(400, 'validation_failed', 'The event is already assigned to this technician');

  const technician = findTechnician(technicianId);
  changeStatus(event, 'assigned', user, { assignee: technician, previousAssignee: previous, note });
  giveTo(event, technician);

  publish(event);
  sendToUsers([previous.id], 'EventAccessRevoked', { eventId });
  notify([previous.id], {
    kind: 'eventTransferredAway',
    eventId,
    title: `${eventId} הועבר ל${technician.name}`,
    body: note || `ע״י ${user.name}`,
  });
  notify([technician.id], {
    kind: 'eventTransferredToYou',
    eventId,
    title: `הועבר אליך: ${event.title}`,
    body: `מ${previous.name} · ע״י ${user.name}`,
  });
  return event;
}

export function transition(
  user: MockUser,
  eventId: string,
  { to, note, expectedVersion, expectedAssignment }: TransitionRequest,
): StoredEvent {
  const event = findEvent(eventId);
  const isDispatcher = user.role === 'dispatcher';

  // Each role must send its own field: a dispatcher the version, a technician the assignment number.
  // עברית: כל תפקיד חייב לשלוח את השדה שלו: סדרן את הגרסה (version), טכנאי את מספר ההקצאה.
  if (isDispatcher) {
    if (expectedVersion === undefined || expectedVersion === null) {
      throw new ProblemError(400, 'validation_failed', 'A dispatcher must send expectedVersion');
    }
    requireVersion(event, expectedVersion);
  } else if (expectedAssignment === undefined || expectedAssignment === null) {
    throw new ProblemError(400, 'validation_failed', 'A technician must send expectedAssignment');
  }

  const actor = TRANSITIONS[event.status]?.[to];
  if (!actor) {
    throw new ProblemError(409, 'invalid_transition', `"${event.status}" to "${to}" is not a valid transition`);
  }

  const isAssignee = event.assignee?.id === user.id;
  const allowed =
    (actor === 'dispatcher' && isDispatcher) ||
    (actor === 'assignee' && isAssignee) ||
    (actor === 'dispatcherOrAssignee' && (isDispatcher || isAssignee));
  if (!allowed) throw forbidden('You may not make this status change');

  // A command the technician gave during an earlier round of work on this event.
  // עברית: פקודה שהטכנאי נתן בסבב עבודה קודם על האירוע הזה.
  if (!isDispatcher && expectedAssignment !== event.assignmentNumber) {
    throw new ProblemError(409, 'assignment_changed', 'The event was assigned again after this command was given');
  }

  changeStatus(event, to, user, { note });
  if (to === 'done' || to === 'cancelled') event.closedAt = new Date().toISOString();

  publish(event);

  if (!isDispatcher) {
    notify(dispatcherIds(), {
      kind: 'statusChanged',
      eventId,
      title: `${eventId} עבר ל"${STATUS_NAMES[to]}"`,
      body: note ? `${user.name} · ${note}` : user.name,
    });
  } else if (event.assignee) {
    notify([event.assignee.id], {
      kind: 'statusChanged',
      eventId,
      title: `${eventId} ${to === 'cancelled' ? 'בוטל' : 'נסגר'} ע״י ${user.name}`,
      body: note || event.title,
    });
  }
  return event;
}

export function setPriority(user: MockUser, eventId: string, priority: boolean): StoredEvent {
  const event = findEvent(eventId);
  requireDispatcher(user);
  if (!isActive(event)) throw new ProblemError(409, 'event_closed', 'The event is closed');

  if (event.priority !== priority) {
    event.priority = priority;
    event.version++;
    publish(event);
  }
  return event;
}

export function acknowledge(user: MockUser, eventId: string): void {
  const event = findEvent(eventId);
  if (event.assignee?.id !== user.id) throw forbidden('Only the assigned technician can acknowledge');

  if (!event.acknowledged) {
    event.acknowledged = true;
    publish(event);
  }
}

export function sendMessage(user: MockUser, eventId: string, text: string): Message {
  const event = findEvent(eventId);
  const isDispatcher = user.role === 'dispatcher';
  if (!isDispatcher && event.assignee?.id !== user.id) {
    throw forbidden('Only dispatchers and the assigned technician can write in this event');
  }
  if (!isActive(event)) throw new ProblemError(409, 'event_closed', 'The event is closed');
  if (!text?.trim()) throw new ProblemError(400, 'validation_failed', 'The message is empty');

  const message: Message = {
    id: nextId('m'),
    eventId,
    sender: { id: user.id, name: user.name },
    senderRole: user.role,
    text: text.trim(),
    sentAt: new Date().toISOString(),
  };
  event.messages.push(message);

  const recipients = audience(event).filter((id) => id !== user.id);
  recipients.forEach((id) => (event.unreadBy[id] = (event.unreadBy[id] ?? 0) + 1));

  publish(event);

  const notifyIds = isDispatcher ? (event.assignee ? [event.assignee.id] : []) : dispatcherIds();
  notify(notifyIds, { kind: 'messageReceived', eventId, title: `${user.name} · ${eventId}`, body: message.text });
  return message;
}

export function markMessagesRead(user: MockUser, eventId: string): void {
  const event = findEvent(eventId);
  if (event.unreadBy[user.id]) {
    event.unreadBy[user.id] = 0;
    sendToUsers([user.id], 'EventChanged', { eventId });
  }
}

/**
 * Tells everyone who may see the event that it is new or that it changed. The message carries only
 * the id; each client then reads the event through the API, in the view its user is allowed.
 * עברית: מודיע לכל מי שרשאי לראות את האירוע שהוא חדש או שהוא השתנה. ההודעה נושאת רק את המזהה;
 * כל לקוח קורא אז את האירוע דרך ה-API, בתצוגה שמותרת למשתמש שלו.
 */
export function publish(event: StoredEvent, method: 'EventChanged' | 'EventCreated' = 'EventChanged'): void {
  sendToUsers(audience(event), method, { eventId: event.id });
}

function audience(event: StoredEvent): string[] {
  return event.assignee ? [...dispatcherIds(), event.assignee.id] : dispatcherIds();
}

const dispatcherIds = () => dispatchers().map((d) => d.id);

function changeStatus(
  event: StoredEvent,
  to: EventStatus,
  actor: MockUser,
  extra: { assignee?: MockUser; previousAssignee?: { id: string; name: string }; note?: string | null } = {},
): void {
  const change: StatusChange = {
    id: nextId('h'),
    at: new Date().toISOString(),
    from: event.status,
    to,
    actor: { id: actor.id, name: actor.name },
    assignee: extra.assignee ? { id: extra.assignee.id, name: extra.assignee.name } : null,
    previousAssignee: extra.previousAssignee ?? null,
    note: extra.note?.trim() || null,
  };
  event.history.push(change);
  event.status = to;
  event.version++;
}

/**
 * The event goes to a technician: on assign and on transfer. Each time is a new assignment number.
 * עברית: האירוע עובר לטכנאי: בהקצאה ובהעברה. כל פעם היא מספר הקצאה (assignment number) חדש.
 */
function giveTo(event: StoredEvent, technician: MockUser): void {
  event.assignee = { id: technician.id, name: technician.name };
  event.assignedAt = new Date().toISOString();
  event.acknowledged = false;
  event.assignmentNumber++;
}

function requireDispatcher(user: MockUser): void {
  if (user.role !== 'dispatcher') throw forbidden('Only a dispatcher can do this');
}

function requireVersion(event: StoredEvent, expectedVersion: number): void {
  if (expectedVersion !== event.version) {
    throw new ProblemError(409, 'version_conflict', 'The event changed while you were working on it', {
      currentVersion: event.version,
    });
  }
}

function findTechnician(technicianId: string): MockUser {
  const technician = state.users.find((u) => u.id === technicianId && u.role === 'technician');
  if (!technician) throw notFound('Technician');
  return technician;
}
