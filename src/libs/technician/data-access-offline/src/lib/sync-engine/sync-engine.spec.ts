import 'fake-indexeddb/auto';
import { HttpErrorResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { FieldEventDetails } from '@field-service/shared/api-models';
import { EventsService, MessagesService, RealtimeService } from '@field-service/shared/data-access-api';
import { defer, NEVER, of, throwError } from 'rxjs';
import { Connectivity } from '../connectivity';
import { TechnicianDb, type OutboxEntry } from '../db/technician-db';
import { SyncEngine } from './sync-engine';

const eventOnServer = (id: string, status: FieldEventDetails['status']) =>
  ({ id, status, version: 7, history: [], messages: [], fields: [] }) as unknown as FieldEventDetails;

const queued = (id: string, command: Pick<OutboxEntry, 'kind' | 'eventId'> & Partial<OutboxEntry>) =>
  ({ id, createdAt: '2026-12-01T10:00:00Z', ...command }) as OutboxEntry;

const networkFailure = () => throwError(() => new HttpErrorResponse({ status: 0 }));
const serverFailure = () => throwError(() => new HttpErrorResponse({ status: 500 }));
const refusal = (status: number, code: string) => throwError(() => new HttpErrorResponse({ status, error: { code } }));

describe('SyncEngine', () => {
  let db: TechnicianDb;
  let engine: SyncEngine;
  const online = signal(true);

  const eventsApi = {
    transitionEvent: vi.fn(),
    acknowledgeEvent: vi.fn(),
    listEvents: vi.fn(),
    getEvent: vi.fn(),
  };
  const messagesApi = { sendMessage: vi.fn() };

  beforeEach(async () => {
    vi.resetAllMocks();
    online.set(true);

    // By default the server accepts everything and holds one event, already in progress.
    // עברית: כברירת מחדל השרת מקבל הכול ומחזיק אירוע אחד, שכבר בטיפול.
    eventsApi.transitionEvent.mockReturnValue(of({}));
    eventsApi.acknowledgeEvent.mockReturnValue(of(undefined));
    messagesApi.sendMessage.mockReturnValue(of({}));
    eventsApi.listEvents.mockReturnValue(of([{ id: 'EV-1' }]));
    eventsApi.getEvent.mockReturnValue(of(eventOnServer('EV-1', 'inProgress')));

    TestBed.configureTestingModule({
      providers: [
        { provide: EventsService, useValue: eventsApi },
        { provide: MessagesService, useValue: messagesApi },
        { provide: RealtimeService, useValue: { on: () => NEVER, connected: NEVER } },
        { provide: Connectivity, useValue: { online } },
      ],
    });

    db = TestBed.inject(TechnicianDb);
    await db.clearUserData();
    engine = TestBed.inject(SyncEngine);

    // The engine syncs once on start-up, from an effect that Angular runs a little later. Run it now
    // and let that sync finish, so it cannot start in the middle of a test and each test observes
    // only its own sync.
    // עברית: המנוע מסנכרן פעם אחת בעלייה, מתוך effect ש-Angular מריץ מעט מאוחר יותר. מריצים אותו עכשיו
    // ונותנים לסנכרון הזה להסתיים, כדי שלא יתחיל באמצע בדיקה וכל בדיקה תראה רק את הסנכרון שלה.
    TestBed.tick();
    await engine.sync();
    await db.events.clear();
    vi.clearAllMocks();
  });

  it('replays the queued commands in the order they were given, each with its idempotency key', async () => {
    await db.outbox.bulkAdd([
      queued('key-1', { kind: 'transition', eventId: 'EV-1', to: 'inProgress', assignment: 2 }),
      queued('key-2', { kind: 'message', eventId: 'EV-1', text: 'הגעתי' }),
    ]);

    await engine.sync();

    // The assignment number travels with the command, so the server can refuse one from an earlier round.
    // עברית: מספר ההקצאה נוסע עם הפקודה, כדי שהשרת יוכל לדחות פקודה מסבב קודם.
    expect(eventsApi.transitionEvent).toHaveBeenCalledWith(
      'EV-1',
      { to: 'inProgress', expectedAssignment: 2 },
      { headers: { 'Idempotency-Key': 'key-1' } },
    );
    expect(messagesApi.sendMessage).toHaveBeenCalledWith('EV-1', { text: 'הגעתי' }, { headers: { 'Idempotency-Key': 'key-2' } });
    expect(eventsApi.transitionEvent.mock.invocationCallOrder[0]).toBeLessThan(messagesApi.sendMessage.mock.invocationCallOrder[0]);
    expect(await db.outbox.count()).toBe(0);
  });

  it('replaces the local copy with the server version after the outbox is empty', async () => {
    await db.events.put({ ...eventOnServer('EV-1', 'assigned'), version: 3 });
    await db.events.put(eventOnServer('EV-OLD', 'assigned'));

    await engine.sync();

    const local = await db.events.toArray();
    expect(local.map((e) => e.id)).toEqual(['EV-1']);
    expect(local[0].status).toBe('inProgress');
    expect(local[0].version).toBe(7);
  });

  it('keeps the outbox and the local changes when the network fails', async () => {
    await db.events.put(eventOnServer('EV-1', 'waitingForInfo'));
    await db.outbox.add(queued('key-1', { kind: 'transition', eventId: 'EV-1', to: 'waitingForInfo' }));
    eventsApi.transitionEvent.mockReturnValue(networkFailure());

    await engine.sync();

    expect(await db.outbox.count()).toBe(1);
    expect(eventsApi.listEvents).not.toHaveBeenCalled();
    expect((await db.events.get('EV-1'))?.status).toBe('waitingForInfo');
  });

  it('keeps a command when the server itself fails, because a failure is not a refusal', async () => {
    await db.outbox.add(queued('key-1', { kind: 'transition', eventId: 'EV-1', to: 'done' }));
    eventsApi.transitionEvent.mockReturnValue(serverFailure());

    await engine.sync();

    expect(await db.outbox.count()).toBe(1);
    expect(await db.issues.count()).toBe(0);
    expect(eventsApi.listEvents).not.toHaveBeenCalled();
  });

  it('does not overwrite a change that was made while it was reading from the server', async () => {
    await db.events.put(eventOnServer('EV-1', 'inProgress'));

    // While the engine reads the event, the technician finishes the work on the screen.
    // עברית: בזמן שהמנוע קורא את האירוע, הטכנאי מסיים את הטיפול על המסך.
    eventsApi.getEvent.mockReturnValue(of(eventOnServer('EV-1', 'done')));
    eventsApi.getEvent.mockImplementationOnce(() =>
      defer(async () => {
        await db.events.update('EV-1', { status: 'done' });
        await db.outbox.add(queued('key-1', { kind: 'transition', eventId: 'EV-1', to: 'done' }));
        return eventOnServer('EV-1', 'inProgress');
      }),
    );
    let statusWhenSent: string | undefined;
    eventsApi.transitionEvent.mockImplementation(() =>
      defer(async () => {
        statusWhenSent = (await db.events.get('EV-1'))?.status;
        return {};
      }),
    );

    await engine.sync();

    expect(statusWhenSent).toBe('done');
    expect(eventsApi.transitionEvent).toHaveBeenCalledTimes(1);
    expect(await db.outbox.count()).toBe(0);
    expect((await db.events.get('EV-1'))?.status).toBe('done');
  });

  it('drops a command the server refuses, reports it, and continues with the rest', async () => {
    await db.outbox.bulkAdd([
      queued('key-1', { kind: 'transition', eventId: 'EV-1', to: 'done' }),
      queued('key-2', { kind: 'message', eventId: 'EV-1', text: 'סיימתי' }),
    ]);
    eventsApi.transitionEvent.mockReturnValue(refusal(409, 'invalid_transition'));

    await engine.sync();

    const issues = await db.issues.toArray();
    expect(issues).toHaveLength(1);
    expect(issues[0]).toMatchObject({ id: 'key-1', eventId: 'EV-1', action: 'עדכון סטטוס ל"הושלם"' });
    expect(messagesApi.sendMessage).toHaveBeenCalled();
    expect(await db.outbox.count()).toBe(0);
    expect(eventsApi.listEvents).toHaveBeenCalled();
  });

  it('explains a refusal caused by the event being assigned to someone else', async () => {
    await db.outbox.add(queued('key-1', { kind: 'transition', eventId: 'EV-1', to: 'inProgress' }));
    eventsApi.transitionEvent.mockReturnValue(refusal(403, 'forbidden'));

    await engine.sync();

    expect((await db.issues.toArray())[0].reason).toBe('האירוע כבר לא מוקצה לך.');
  });

  it('does nothing without reception', async () => {
    await db.outbox.add(queued('key-1', { kind: 'acknowledge', eventId: 'EV-1' }));
    online.set(false);

    await engine.sync();

    expect(eventsApi.acknowledgeEvent).not.toHaveBeenCalled();
    expect(await db.outbox.count()).toBe(1);
  });
});
