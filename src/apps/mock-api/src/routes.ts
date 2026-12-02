import { Router, type Request, type RequestHandler, type Response } from 'express';
import type { Technician } from '@field-service/shared/api-models';
import { assignAndSettle, createRequest, decideRequest, listRequestsFor, transitionAndSettle, withdrawRequest } from './assignment-requests';
import { login, logout, requireUser, type AuthenticatedRequest } from './auth';
import { acknowledge, assertCanView, findEvent, markMessagesRead, sendMessage, setPriority, transfer } from './events';
import { isConnected } from './hub';
import { findNotification, markReceived, pushPublicKey, toNotification } from './notifications';
import { forbidden } from './problem';
import { isActive, state, technicians, toEventDetailsFor, toEventFor, type MockUser } from './state';

type Handler = (user: MockUser, req: Request, res: Response) => unknown;

/**
 * Runs a handler for the signed-in user and sends what it returns (204 when it returns nothing).
 * עברית: מריץ handler עבור המשתמש המחובר ושולח את מה שהוא מחזיר (204 כשהוא לא מחזיר דבר).
 */
const route =
  (handler: Handler, status = 200): RequestHandler =>
  (req, res) => {
    const result = handler((req as AuthenticatedRequest).user, req, res);
    if (result === undefined) res.status(204).end();
    else res.status(status).send(result);
  };

/**
 * Commands that carry an Idempotency-Key run once; a repeat returns the first result.
 * This is what lets the technician app replay its offline queue safely.
 *
 * עברית: פקודות (commands) שנושאות Idempotency-Key רצות פעם אחת; חזרה עליהן מחזירה את התוצאה הראשונה.
 * זה מה שמאפשר לאפליקציית הטכנאי לשדר מחדש בבטחה את התור שנצבר בלי קליטה.
 */
const idempotent =
  (handler: Handler): Handler =>
  (user, req, res) => {
    const key = req.header('idempotency-key');
    if (!key) return handler(user, req, res);

    const cacheKey = `${user.id}:${key}`;
    if (!state.handledIdempotencyKeys.has(cacheKey)) {
      state.handledIdempotencyKeys.set(cacheKey, handler(user, req, res));
    }
    return state.handledIdempotencyKeys.get(cacheKey);
  };

export const api = Router();

api.post('/auth/login', (req, res) => {
  res.send(login(req, res));
});

api.post('/auth/logout', (req, res) => {
  logout(req, res);
  res.status(204).end();
});

api.use(requireUser);

api.get('/auth/me', route((user) => ({ id: user.id, name: user.name, role: user.role })));

// ── events · אירועים ──────────────────────────────────────────────────────────────────

api.get(
  '/events',
  route((user, req) => {
    const wantClosed = req.query['state'] === 'closed';
    return state.events
      .filter((e) => isActive(e) !== wantClosed)
      .filter((e) => user.role === 'dispatcher' || e.assignee?.id === user.id)
      .map((e) => toEventFor(user, e));
  }),
);

api.get(
  '/events/unassigned',
  route((user) => state.events.filter((e) => e.status === 'new').map((e) => toEventFor(user, e))),
);

api.get(
  '/events/:eventId',
  route((user, req) => {
    const event = findEvent(req.params['eventId']);
    assertCanView(user, event);
    return toEventDetailsFor(user, event);
  }),
);

api.post('/events/:eventId/assign', route((user, req) => toEventFor(user, assignAndSettle(user, req.params['eventId'], req.body))));
api.post('/events/:eventId/transfer', route((user, req) => toEventFor(user, transfer(user, req.params['eventId'], req.body))));
api.post(
  '/events/:eventId/transition',
  route(idempotent((user, req) => toEventFor(user, transitionAndSettle(user, req.params['eventId'], req.body)))),
);
api.put('/events/:eventId/priority', route((user, req) => toEventFor(user, setPriority(user, req.params['eventId'], req.body.priority))));
api.post('/events/:eventId/acknowledge', route((user, req) => acknowledge(user, req.params['eventId'])));

// ── messages · הודעות ────────────────────────────────────────────────────────────────

api.post('/events/:eventId/messages', route(idempotent((user, req) => sendMessage(user, req.params['eventId'], req.body.text)), 201));
api.post('/events/:eventId/messages/read', route((user, req) => markMessagesRead(user, req.params['eventId'])));

// ── technicians · טכנאים ─────────────────────────────────────────────────────────────

api.get(
  '/technicians',
  route((user): Technician[] => {
    if (user.role !== 'dispatcher') throw forbidden('Only a dispatcher can list technicians');
    return technicians().map(toTechnician);
  }),
);

// ── assignment requests · בקשות הקצאה ─────────────────────────────────────────────────────

api.get('/assignment-requests', route((user) => listRequestsFor(user)));
api.post('/events/:eventId/assignment-requests', route((user, req) => createRequest(user, req.params['eventId'], req.body?.note), 201));
api.delete('/assignment-requests/:requestId', route((user, req) => withdrawRequest(user, req.params['requestId'])));
api.post('/assignment-requests/:requestId/decision', route((user, req) => decideRequest(user, req.params['requestId'], req.body.approve)));

// ── notifications · התראות ───────────────────────────────────────────────────────────

api.get(
  '/notifications',
  route((user) => state.notifications.filter((n) => n.userId === user.id).map(toNotification)),
);

// The client's answer to NotificationAvailable, in two steps: it reads the notification, shows it,
// and only then confirms. Reading alone does not tell the server that the user saw anything.
// עברית: התשובה של הלקוח ל-NotificationAvailable, בשני צעדים: הוא קורא את ההתראה, מציג אותה,
// ורק אז מאשר. הקריאה לבדה לא אומרת לשרת שהמשתמש ראה משהו.
api.get(
  '/notifications/:notificationId',
  route((user, req) => toNotification(findNotification(user, req.params['notificationId']))),
);

api.post(
  '/notifications/:notificationId/received',
  route((user, req) => markReceived(user, req.params['notificationId'])),
);

api.post(
  '/notifications/read',
  route((user, req) => {
    const ids: string[] | undefined = req.body.ids;
    state.notifications
      .filter((n) => n.userId === user.id && (req.body.all || ids?.includes(n.id)))
      .forEach((n) => (n.read = true));
  }),
);

// ── push · מנויי Push ────────────────────────────────────────────────────────────────────

api.get('/push/public-key', route(() => ({ publicKey: pushPublicKey })));

api.put(
  '/push/subscriptions',
  route((user, req) => {
    removeSubscription(req.body.endpoint);
    state.pushSubscriptions.push({ ...req.body, userId: user.id });
  }),
);

api.post('/push/subscriptions/remove', route((_user, req) => removeSubscription(req.body.endpoint)));

function removeSubscription(endpoint: string): void {
  state.pushSubscriptions = state.pushSubscriptions.filter((s) => s.endpoint !== endpoint);
}

export function isOnline(userId: string): boolean {
  return isConnected(userId) || state.simulatedOnline.has(userId);
}

export function toTechnician(user: MockUser): Technician {
  const registered = state.pushSubscriptions.find((s) => s.userId === user.id);
  return {
    id: user.id,
    name: user.name,
    online: isOnline(user.id),
    lastSeenAt: state.lastSeenAt[user.id] ?? null,
    pushRegistered: Boolean(registered) || user.pushDeviceName !== null,
    pushDeviceName: registered?.deviceName ?? user.pushDeviceName,
    activeEventIds: state.events.filter((e) => e.assignee?.id === user.id && isActive(e)).map((e) => e.id),
  };
}
