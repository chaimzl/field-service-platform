import type { AssignRequest, AssignmentRequest, TransitionRequest } from '@field-service/shared/api-models';
import { assign, findEvent, transition } from './events';
import { sendToUsers } from './hub';
import { notify } from './notifications';
import { forbidden, notFound, ProblemError } from './problem';
import { dispatchers, nextId, state, type MockUser } from './state';

/**
 * Assigns the event, then approves the winner's request and rejects the others.
 * עברית: מקצה את האירוע, ואז מאשר את הבקשה (request) של הטכנאי שקיבל אותו ודוחה את האחרות.
 */
export function assignAndSettle(user: MockUser, eventId: string, body: AssignRequest) {
  const event = assign(user, eventId, body);
  settlePendingRequests(eventId, body.technicianId, user);
  return event;
}

/**
 * Changes the status; a cancelled event also rejects the requests that were waiting for it.
 * עברית: משנה את הסטטוס; אירוע שבוטל דוחה גם את הבקשות שחיכו לו.
 */
export function transitionAndSettle(user: MockUser, eventId: string, body: TransitionRequest) {
  const event = transition(user, eventId, body);
  if (body.to === 'cancelled') settlePendingRequests(eventId, null, null);
  return event;
}

export function listRequestsFor(user: MockUser): AssignmentRequest[] {
  return user.role === 'dispatcher' ? state.requests : state.requests.filter((r) => r.technician.id === user.id);
}

export function createRequest(user: MockUser, eventId: string, note: string | undefined): AssignmentRequest {
  if (user.role !== 'technician') throw forbidden('Only a technician can ask for an event');

  const event = findEvent(eventId);
  if (event.status !== 'new') throw new ProblemError(409, 'already_assigned', 'The event is already assigned');

  const alreadyAsked = state.requests.some((r) => r.eventId === eventId && r.technician.id === user.id && r.status === 'pending');
  if (alreadyAsked) throw new ProblemError(409, 'already_requested', 'You already asked for this event');

  const request: AssignmentRequest = {
    id: nextId('r'),
    eventId,
    technician: { id: user.id, name: user.name },
    note: note?.trim() || null,
    status: 'pending',
    createdAt: new Date().toISOString(),
    decidedAt: null,
    decidedBy: null,
  };
  state.requests.unshift(request);

  broadcast(request);
  notify(
    dispatchers().map((d) => d.id),
    { kind: 'assignmentRequested', eventId, title: `בקשה מ${user.name} לקחת את ${eventId}`, body: request.note ?? event.title },
  );
  return request;
}

export function withdrawRequest(user: MockUser, requestId: string): void {
  const request = findPendingRequest(requestId);
  if (request.technician.id !== user.id) throw forbidden('Only the technician who asked can withdraw the request');

  close(request, 'withdrawn', null);
}

export function decideRequest(user: MockUser, requestId: string, approve: boolean): AssignmentRequest {
  if (user.role !== 'dispatcher') throw forbidden('Only a dispatcher decides on requests');
  const request = findPendingRequest(requestId);

  if (approve) {
    // Assigning settles every pending request for the event, including this one.
    // עברית: ההקצאה סוגרת כל בקשה ממתינה לאירוע, כולל זו.
    const event = findEvent(request.eventId);
    assignAndSettle(user, event.id, { technicianId: request.technician.id, expectedVersion: event.version });
    notify([request.technician.id], {
      kind: 'assignmentRequestApproved',
      eventId: request.eventId,
      title: 'הבקשה אושרה',
      body: `${request.eventId} נוסף לרשימה שלך`,
    });
  } else {
    close(request, 'rejected', user);
    notifyRejected(request, `${request.eventId} · ${user.name}`);
  }
  return request;
}

/**
 * When an event is assigned or cancelled, the winner's request (if any) is approved and
 * every other pending request for the event is rejected automatically.
 *
 * עברית: כשאירוע מוקצה או מבוטל, הבקשה של הטכנאי שקיבל אותו (אם יש) מאושרת,
 * וכל בקשה ממתינה אחרת לאותו אירוע נדחית אוטומטית.
 */
function settlePendingRequests(eventId: string, winnerId: string | null, decidedBy: MockUser | null): void {
  const pending = state.requests.filter((r) => r.eventId === eventId && r.status === 'pending');
  for (const request of pending) {
    if (request.technician.id === winnerId) {
      close(request, 'approved', decidedBy);
    } else {
      close(request, 'rejected', null);
      notifyRejected(request, `${eventId} הוקצה לטכנאי אחר`);
    }
  }
}

function close(request: AssignmentRequest, status: AssignmentRequest['status'], decidedBy: MockUser | null): void {
  request.status = status;
  request.decidedAt = new Date().toISOString();
  request.decidedBy = decidedBy ? { id: decidedBy.id, name: decidedBy.name } : null;
  broadcast(request);
}

function broadcast(request: AssignmentRequest): void {
  const recipients = [...dispatchers().map((d) => d.id), request.technician.id];
  sendToUsers(recipients, 'AssignmentRequestChanged', { requestId: request.id, eventId: request.eventId });
}

function notifyRejected(request: AssignmentRequest, body: string): void {
  notify([request.technician.id], { kind: 'assignmentRequestRejected', eventId: request.eventId, title: 'הבקשה לא אושרה', body });
}

function findPendingRequest(requestId: string): AssignmentRequest {
  const request = state.requests.find((r) => r.id === requestId);
  if (!request) throw notFound('Request');
  if (request.status !== 'pending') throw new ProblemError(409, 'request_already_decided', 'The request was already handled');
  return request;
}
