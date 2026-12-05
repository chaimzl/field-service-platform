import { computed, inject, Injectable, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import type {
  AssignmentRequest,
  EventStatus,
  FieldEvent,
  FieldEventDetails,
  Message,
  Technician,
  TechnicianPresence,
} from '@field-service/shared/api-models';
import {
  AssignmentRequestsService,
  EventsService,
  MessagesService,
  problemOf,
  RealtimeService,
  TechniciansService,
} from '@field-service/shared/data-access-api';
import { byPriorityThenNewest, isActive } from '@field-service/shared/util-events';
import { catchError, EMPTY, forkJoin, Observable, retry, tap, throwError, timer } from 'rxjs';

/**
 * How long a just-arrived event is highlighted in the queue.
 * עברית: כמה זמן אירוע שזה עתה הגיע מודגש בתור.
 */
const NEW_ARRIVAL_HIGHLIGHT_MS = 12_000;
const REFRESH_RETRY_MS = 1000;

/**
 * Everything the dispatcher console shows, in memory.
 *
 * It is loaded once over REST and then kept current by the hub: a message says which event or
 * request changed, and the store reads that one again. So every screen reads the same signals.
 * Commands go to the server; the store updates from the server's answer and never guesses the
 * result of a command.
 *
 * עברית: כל מה שקונסולת הסדרן מציגה, בזיכרון.
 * נטען פעם אחת ב-REST ונשמר מעודכן על ידי ה-hub: הודעה אומרת איזה אירוע או בקשה השתנו,
 * וה-store קורא אותם שוב. כך כל המסכים קוראים את אותם signals.
 * פקודות (commands) נשלחות לשרת; ה-store מתעדכן מתשובת השרת ולעולם אינו מנחש את תוצאת הפקודה.
 */
@Injectable({ providedIn: 'root' })
export class DispatchStore {
  private readonly eventsApi = inject(EventsService);
  private readonly messagesApi = inject(MessagesService);
  private readonly techniciansApi = inject(TechniciansService);
  private readonly requestsApi = inject(AssignmentRequestsService);
  private readonly realtime = inject(RealtimeService);

  // ── state · מצב ──────────────────────────────────────────────────────────────────

  private readonly events = signal<FieldEvent[]>([]);
  readonly technicians = signal<Technician[]>([]);
  readonly requests = signal<AssignmentRequest[]>([]);
  readonly loaded = signal(false);

  /**
   * The event open on the event screen: its id as soon as it is chosen, its details once they load.
   * עברית: האירוע הפתוח (open event) במסך האירוע: המזהה שלו מיד כשנבחר, והפרטים שלו כשנטענו.
   */
  readonly openEventId = signal<string | null>(null);
  readonly openEvent = signal<FieldEventDetails | null>(null);

  /**
   * Ids of events that arrived in the last few seconds.
   * עברית: מזהי אירועים שהגיעו בשניות האחרונות.
   */
  readonly newArrivalIds = signal<ReadonlySet<string>>(new Set());

  // ── derived · ערכים נגזרים ────────────────────────────────────────────────────────────────

  readonly activeEvents = computed(() => this.events().filter(isActive).sort(byPriorityThenNewest));
  readonly closedEvents = computed(() =>
    this.events()
      .filter((e) => !isActive(e))
      .sort((a, b) => (b.closedAt ?? '').localeCompare(a.closedAt ?? '')),
  );
  readonly pendingRequests = computed(() => this.requests().filter((r) => r.status === 'pending'));

  /**
   * Active events of each technician, by technician id.
   * עברית: האירועים הפעילים של כל טכנאי, לפי מזהה הטכנאי.
   */
  readonly activeEventsByTechnician = computed(() => {
    const byTechnician = new Map<string, FieldEvent[]>();
    for (const event of this.activeEvents()) {
      if (!event.assignee) continue;
      byTechnician.set(event.assignee.id, [...(byTechnician.get(event.assignee.id) ?? []), event]);
    }
    return byTechnician;
  });

  constructor() {
    // The hub says only which event or request changed; the data is read through the REST API.
    // עברית: ה-hub אומר רק איזה אירוע או בקשה השתנו; הנתונים נקראים דרך ה-REST API.
    this.realtime
      .on('EventCreated')
      .pipe(takeUntilDestroyed())
      .subscribe(({ eventId }) => {
        this.refreshEvent(eventId);
        this.highlightArrival(eventId);
      });
    this.realtime
      .on('EventChanged')
      .pipe(takeUntilDestroyed())
      .subscribe(({ eventId }) => this.refreshEvent(eventId));
    this.realtime
      .on('AssignmentRequestChanged')
      .pipe(takeUntilDestroyed())
      .subscribe(() => this.loadRequests());
    this.realtime
      .on('TechnicianPresenceChanged')
      .pipe(takeUntilDestroyed())
      .subscribe((presence) => this.onPresenceChanged(presence));

    // Whatever the server sent while there was no connection is lost, so reload whenever it comes up.
    // עברית: מה שהשרת שלח בזמן שלא היה חיבור אבד, ולכן טוענים מחדש בכל פעם שהחיבור עולה.
    this.realtime.connected.pipe(takeUntilDestroyed()).subscribe(() => this.reload());
  }

  // ── loading · טעינה ────────────────────────────────────────────────────────────────

  /**
   * Loads the queue, the technicians and the requests, each on its own, so a part that fails does not
   * keep the others off the screen. The queue matters most: its read is tried twice more when it got
   * no answer from the server, and after that the reload on reconnect brings it.
   *
   * עברית: טוען את התור, את הטכנאים ואת הבקשות, כל אחד בנפרד, כדי שחלק שנכשל לא ימנע מהאחרים
   * להופיע על המסך. התור חשוב מכולם: קריאה שלו שלא קיבלה תשובה מהשרת מנוסה עוד פעמיים,
   * ואחרי זה הטעינה מחדש בהתחברות חוזרת (reconnect) מביאה אותו.
   */
  load(): void {
    this.loadQueue();
    this.loadTechnicians();
    this.loadRequests();
  }

  /**
   * Loads the full details of an event for the event screen.
   * עברית: טוען את הפרטים המלאים של אירוע עבור מסך האירוע.
   */
  openEventDetails(eventId: string): void {
    this.openEventId.set(eventId);
    if (this.openEvent()?.id !== eventId) this.openEvent.set(null);

    this.eventsApi.getEvent(eventId).subscribe({
      next: (details) => this.openEvent.set(details),
      error: () => this.openEvent.set(null),
    });
  }

  closeEventDetails(): void {
    this.openEventId.set(null);
    this.openEvent.set(null);
  }

  // ── commands · פקודות ───────────────────────────────────────────────────────────────

  assign(event: FieldEvent, technicianId: string): Observable<FieldEvent> {
    const request = this.eventsApi.assignEvent(event.id, { technicianId, expectedVersion: event.version });
    return this.applyResult(event.id, request);
  }

  transfer(event: FieldEvent, technicianId: string, note: string): Observable<FieldEvent> {
    const request = this.eventsApi.transferEvent(event.id, { technicianId, note, expectedVersion: event.version });
    return this.applyResult(event.id, request);
  }

  changeStatus(event: FieldEvent, to: EventStatus, note = ''): Observable<FieldEvent> {
    const request = this.eventsApi.transitionEvent(event.id, { to, note, expectedVersion: event.version });
    return this.applyResult(event.id, request);
  }

  setPriority(event: FieldEvent, priority: boolean): Observable<FieldEvent> {
    return this.applyResult(event.id, this.eventsApi.setEventPriority(event.id, { priority }));
  }

  /**
   * The conversation on screen is read again from the server, so it shows the message as it was stored.
   * עברית: השיחה שעל המסך נקראת שוב מהשרת, כך שהיא מציגה את ההודעה כפי שנשמרה.
   */
  sendMessage(eventId: string, text: string): Observable<Message> {
    return this.messagesApi.sendMessage(eventId, { text }).pipe(tap(() => this.refreshEvent(eventId)));
  }

  markMessagesRead(eventId: string): void {
    this.messagesApi.markMessagesRead(eventId).subscribe();
  }

  decideRequest(request: AssignmentRequest, approve: boolean): Observable<AssignmentRequest> {
    return this.requestsApi
      .decideAssignmentRequest(request.id, { approve })
      .pipe(tap((decided) => this.requests.update((list) => upsert(list, decided))));
  }

  // ── internals · פנימי ──────────────────────────────────────────────────────────────

  /**
   * Stores the event the server returned. When the server says the event changed in the meantime
   * (version conflict), reloads it so the user sees the current state before trying again.
   *
   * עברית: שומר את האירוע שהשרת החזיר. כשהשרת מודיע שהאירוע השתנה בינתיים
   * (התנגשות גרסאות, version conflict), טוען אותו מחדש כדי שהמשתמש יראה את המצב הנוכחי לפני ניסיון נוסף.
   */
  private applyResult(eventId: string, request: Observable<FieldEvent>): Observable<FieldEvent> {
    return request.pipe(
      tap((event) => this.applyEvent(event)),
      catchError((error: unknown) => {
        if (problemOf(error)?.code === 'version_conflict') this.refreshEvent(eventId);
        return throwError(() => error);
      }),
    );
  }

  private reload(): void {
    this.load();
    const open = this.openEvent();
    if (open) this.openEventDetails(open.id);
  }

  private loadQueue(): void {
    forkJoin({
      active: this.eventsApi.listEvents({ state: 'active' }),
      closed: this.eventsApi.listEvents({ state: 'closed' }),
    })
      .pipe(retryWhenNoAnswer(), catchError(() => EMPTY))
      .subscribe(({ active, closed }) => {
        this.events.set([...active, ...closed]);
        this.loaded.set(true);
      });
  }

  private loadTechnicians(): void {
    this.techniciansApi
      .listTechnicians()
      .pipe(catchError(() => EMPTY))
      .subscribe((technicians) => this.technicians.set(technicians));
  }

  private loadRequests(): void {
    this.requestsApi
      .listAssignmentRequests()
      .pipe(catchError(() => EMPTY))
      .subscribe((requests) => this.requests.set(requests));
  }

  /**
   * Reads one event from the server and puts it in the list, and on the event screen when it is the open one.
   * A hub message carries only the id, so a read that fails would leave the screen behind with nothing
   * to correct it: a read that got no answer from the server is tried twice more. If those fail too,
   * the connection is in trouble, and the reload on reconnect brings everything.
   *
   * עברית: קורא אירוע אחד מהשרת ומכניס אותו לרשימה, וגם למסך האירוע כשהוא האירוע הפתוח.
   * הודעת hub נושאת רק את המזהה, ולכן קריאה שנכשלת הייתה משאירה את המסך מאחור בלי שמשהו יתקן אותו:
   * קריאה שלא קיבלה תשובה מהשרת מנוסה עוד פעמיים. אם גם הן נכשלות, יש בעיה בחיבור,
   * והטעינה מחדש בהתחברות חוזרת (reconnect) מביאה הכול.
   */
  private refreshEvent(eventId: string): void {
    this.eventsApi
      .getEvent(eventId)
      .pipe(retryWhenNoAnswer(), catchError(() => EMPTY))
      .subscribe((details) => {
        this.events.update((list) => upsert(list, details));
        if (this.openEventId() === eventId) this.openEvent.set(details);
      });
  }

  private highlightArrival(eventId: string): void {
    this.newArrivalIds.update((ids) => new Set(ids).add(eventId));
    setTimeout(() => {
      this.newArrivalIds.update((ids) => new Set([...ids].filter((id) => id !== eventId)));
    }, NEW_ARRIVAL_HIGHLIGHT_MS);
  }

  /**
   * Stores the event that a command returned.
   * עברית: שומר את האירוע שפקודה החזירה.
   */
  private applyEvent(event: FieldEvent): void {
    this.events.update((list) => upsert(list, event));

    const open = this.openEvent();
    if (open?.id !== event.id) return;

    // Apply the new fields at once, so the next command is sent with the current version.
    // עברית: מחילים את השדות החדשים מיד, כדי שהפקודה הבאה תישלח עם הגרסה (version) הנוכחית.
    this.openEvent.set({ ...open, ...event });

    // The open event also shows history, which the command's answer does not carry: fetch the details again.
    // עברית: האירוע הפתוח מציג גם היסטוריה, שתשובת הפקודה אינה נושאת: מביאים שוב את הפרטים.
    if (open.version !== event.version) this.refreshEvent(event.id);
  }

  private onPresenceChanged(presence: TechnicianPresence): void {
    this.technicians.update((list) =>
      list.map((t) =>
        t.id === presence.technicianId ? { ...t, online: presence.online, lastSeenAt: presence.lastSeenAt ?? t.lastSeenAt } : t,
      ),
    );
  }
}

/**
 * Replaces the item with the same id, or adds it when it is new.
 * עברית: מחליף את הפריט בעל אותו מזהה, או מוסיף אותו אם הוא חדש.
 */
function upsert<T extends { id: string }>(list: T[], item: T): T[] {
  const exists = list.some((existing) => existing.id === item.id);
  return exists ? list.map((existing) => (existing.id === item.id ? item : existing)) : [item, ...list];
}

/**
 * Tries a read twice more when it got no answer from the server. A problem answer (the server said no)
 * is not tried again.
 * עברית: מנסה קריאה עוד פעמיים כשלא התקבלה תשובה מהשרת. תשובת problem (השרת סירב) אינה מנוסה שוב.
 */
function retryWhenNoAnswer<T>() {
  return retry<T>({ count: 2, delay: (error) => (problemOf(error) ? throwError(() => error) : timer(REFRESH_RETRY_MS)) });
}
