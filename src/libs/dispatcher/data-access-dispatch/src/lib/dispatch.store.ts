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
import { catchError, forkJoin, Observable, tap, throwError } from 'rxjs';

/**
 * How long a just-arrived event is highlighted in the queue.
 * עברית: כמה זמן אירוע שזה עתה הגיע מודגש בתור.
 */
const NEW_ARRIVAL_HIGHLIGHT_MS = 12_000;

/**
 * Everything the dispatcher console shows, in memory.
 *
 * It is loaded once over REST and then kept current by the SignalR messages, so every screen
 * reads the same signals. Commands go to the server; the store updates from the server's answer
 * and never guesses the result of a command.
 *
 * עברית: כל מה שקונסולת הסדרן מציגה, בזיכרון.
 * נטען פעם אחת ב-REST ונשמר מעודכן על ידי הודעות SignalR, כך שכל המסכים
 * קוראים את אותם signals. פקודות (commands) נשלחות לשרת; ה-store מתעדכן מתשובת השרת
 * ולעולם אינו מנחש את תוצאת הפקודה.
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
    this.realtime.on('EventCreated').pipe(takeUntilDestroyed()).subscribe((event) => this.onEventCreated(event));
    this.realtime.on('EventUpdated').pipe(takeUntilDestroyed()).subscribe((event) => this.onEventUpdated(event));
    this.realtime.on('MessageAdded').pipe(takeUntilDestroyed()).subscribe((message) => this.onMessageAdded(message));
    this.realtime
      .on('AssignmentRequestChanged')
      .pipe(takeUntilDestroyed())
      .subscribe((request) => this.requests.update((list) => upsert(list, request)));
    this.realtime
      .on('TechnicianPresenceChanged')
      .pipe(takeUntilDestroyed())
      .subscribe((presence) => this.onPresenceChanged(presence));

    // Whatever the server sent while there was no connection is lost, so reload whenever it comes up.
    // עברית: מה שהשרת שלח בזמן שלא היה חיבור אבד, ולכן טוענים מחדש בכל פעם שהחיבור עולה.
    this.realtime.connected.pipe(takeUntilDestroyed()).subscribe(() => this.reload());
  }

  // ── loading · טעינה ────────────────────────────────────────────────────────────────

  load(): void {
    forkJoin({
      active: this.eventsApi.listEvents({ state: 'active' }),
      closed: this.eventsApi.listEvents({ state: 'closed' }),
      technicians: this.techniciansApi.listTechnicians(),
      requests: this.requestsApi.listAssignmentRequests(),
    }).subscribe(({ active, closed, technicians, requests }) => {
      this.events.set([...active, ...closed]);
      this.technicians.set(technicians);
      this.requests.set(requests);
      this.loaded.set(true);
    });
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
   * The stored message comes back over SignalR like everyone else's, so there is nothing to apply here.
   * עברית: ההודעה שנשמרה חוזרת דרך SignalR כמו של כל אחד אחר, ולכן אין מה לעדכן כאן.
   */
  sendMessage(eventId: string, text: string): Observable<Message> {
    return this.messagesApi.sendMessage(eventId, { text });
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
      tap((event) => this.onEventUpdated(event)),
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

  private refreshEvent(eventId: string): void {
    this.eventsApi.getEvent(eventId).subscribe((details) => {
      this.events.update((list) => upsert(list, details));
      if (this.openEvent()?.id === eventId) this.openEvent.set(details);
    });
  }

  private onEventCreated(event: FieldEvent): void {
    this.events.update((list) => upsert(list, event));

    this.newArrivalIds.update((ids) => new Set(ids).add(event.id));
    setTimeout(() => {
      this.newArrivalIds.update((ids) => new Set([...ids].filter((id) => id !== event.id)));
    }, NEW_ARRIVAL_HIGHLIGHT_MS);
  }

  private onEventUpdated(event: FieldEvent): void {
    this.events.update((list) => upsert(list, event));

    const open = this.openEvent();
    if (open?.id !== event.id) return;

    // Apply the new fields at once, so the next command is sent with the current version.
    // עברית: מחילים את השדות החדשים מיד, כדי שהפקודה הבאה תישלח עם הגרסה (version) הנוכחית.
    this.openEvent.set({ ...open, ...event });

    // The open event also shows history, which the update does not carry: fetch the details again.
    // עברית: האירוע הפתוח מציג גם היסטוריה, שהעדכון אינו נושא: מביאים שוב את הפרטים.
    if (open.version !== event.version) this.openEventDetails(event.id);
  }

  private onMessageAdded(message: Message): void {
    const open = this.openEvent();
    const alreadyShown = open?.messages.some((m) => m.id === message.id);
    if (open?.id === message.eventId && !alreadyShown) {
      this.openEvent.set({ ...open, messages: [...open.messages, message] });
    }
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
