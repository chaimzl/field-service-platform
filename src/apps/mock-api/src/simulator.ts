import { Router } from 'express';
import type { StatusChange } from '@field-service/shared/api-models';
import { publish } from './events';
import { notify } from './notifications';
import { EVENT_TEMPLATES, SOURCES, type EventTemplate } from './seed';
import { dispatchers, nextId, state, type StoredEvent } from './state';

/**
 * Stands in for the Agent pipeline (source -> Agent -> server): creates a new event the way
 * the server would after receiving one, then notifies the dispatchers in real time.
 *
 * עברית: מחליף את שרשרת ה-Agent (מקור -> Agent -> שרת): יוצר אירוע חדש כפי שהשרת
 * היה יוצר אחרי שקיבל אחד, ואז מודיע לסדרנים בזמן אמת.
 */
export function createIncomingEvent(template: EventTemplate = randomTemplate()): StoredEvent {
  const source = SOURCES[template.source];
  const created: StatusChange = {
    id: nextId('h'),
    at: new Date().toISOString(),
    from: null,
    to: 'new',
    actor: null,
    assignee: null,
    previousAssignee: null,
    note: null,
  };

  const event: StoredEvent = {
    id: `EV-${state.nextEventNumber++}`,
    title: template.title,
    description: template.description,
    status: 'new',
    priority: false,
    location: template.location,
    source: {
      id: source.id,
      name: source.name,
      agentName: source.agentName,
      externalId: `${source.prefix}-${Math.floor(10_000 + Math.random() * 89_999)}`,
    },
    fields: template.fields,
    assignee: null,
    version: 1,
    assignmentNumber: 0,
    createdAt: created.at,
    assignedAt: null,
    closedAt: null,
    acknowledged: true,
    unreadMessages: 0,
    history: [created],
    messages: [],
    unreadBy: {},
  };
  state.events.unshift(event);

  publish(event, 'EventCreated');
  notify(
    dispatchers().map((d) => d.id),
    { kind: 'eventCreated', eventId: event.id, title: event.title, body: `${source.name} · ${event.location.address}` },
  );
  return event;
}

const randomTemplate = () => EVENT_TEMPLATES[Math.floor(Math.random() * EVENT_TEMPLATES.length)];

/**
 * Creates an event every `intervalMs`, so the dispatcher screen shows live traffic.
 * עברית: יוצר אירוע כל intervalMs, כדי שמסך הסדרן יציג תנועה חיה.
 */
export function startSimulator(intervalMs: number): void {
  setInterval(() => createIncomingEvent(), intervalMs);
}

/**
 * Endpoints that exist only in the mock, for demos and end-to-end tests.
 * POST /mock/events creates an incoming event on demand.
 *
 * עברית: נקודות קצה שקיימות רק בשרת הדמה, להדגמות ולבדיקות קצה-לקצה.
 * POST /mock/events יוצר אירוע נכנס לפי דרישה.
 */
export const mockControls = Router();

mockControls.post('/events', (req, res) => {
  const template = EVENT_TEMPLATES.find((t) => t.title === req.body?.title);
  const event = createIncomingEvent(template);
  res.status(201).send({ id: event.id });
});
