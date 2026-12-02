import { computed, inject, Injectable, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import type { AssignmentRequest, FieldEvent } from '@field-service/shared/api-models';
import { AssignmentRequestsService, EventsService, RealtimeService } from '@field-service/shared/data-access-api';
import { byPriorityThenNewest } from '@field-service/shared/util-events';
import { forkJoin, Observable, tap } from 'rxjs';

/**
 * Events nobody was assigned to yet, and this technician's requests to take them.
 * Asking for an event needs the dispatcher's answer, so this part of the app works online only
 * and is not kept in the local database.
 *
 * עברית: אירועים שעוד לא הוקצו לאף אחד, והבקשות (requests) של הטכנאי הזה לקחת אותם.
 * בקשה לאירוע דורשת את תשובת הסדרן, ולכן החלק הזה של האפליקציה עובד רק עם קליטה
 * ואינו נשמר בבסיס הנתונים המקומי.
 */
@Injectable({ providedIn: 'root' })
export class UnassignedEventsStore {
  private readonly eventsApi = inject(EventsService);
  private readonly requestsApi = inject(AssignmentRequestsService);
  private readonly realtime = inject(RealtimeService);

  private readonly unassigned = signal<FieldEvent[]>([]);
  readonly requests = signal<AssignmentRequest[]>([]);
  readonly loaded = signal(false);

  readonly events = computed(() => [...this.unassigned()].sort(byPriorityThenNewest));

  /**
   * This technician's latest request for each event, by event id.
   * עברית: הבקשה האחרונה של הטכנאי הזה לכל אירוע, לפי מזהה האירוע.
   */
  readonly latestRequestByEvent = computed(() => {
    const latest = new Map<string, AssignmentRequest>();
    for (const request of this.requests()) {
      const known = latest.get(request.eventId);
      if (!known || request.createdAt > known.createdAt) latest.set(request.eventId, request);
    }
    return latest;
  });

  constructor() {
    // The dispatcher answered, or another request for the same event won: refresh, since the list changed too.
    // עברית: הסדרן ענה, או שבקשה אחרת לאותו אירוע זכתה: מרעננים, כי גם הרשימה השתנתה.
    this.realtime
      .on('AssignmentRequestChanged')
      .pipe(takeUntilDestroyed())
      .subscribe(() => this.load());
  }

  load(): void {
    forkJoin({
      events: this.eventsApi.listUnassignedEvents(),
      requests: this.requestsApi.listAssignmentRequests(),
    }).subscribe(({ events, requests }) => {
      this.unassigned.set(events);
      this.requests.set(requests);
      this.loaded.set(true);
    });
  }

  request(eventId: string, note: string): Observable<AssignmentRequest> {
    return this.requestsApi
      .requestAssignment(eventId, { note })
      .pipe(tap((request) => this.requests.update((list) => [request, ...list])));
  }

  withdraw(request: AssignmentRequest): Observable<void> {
    return this.requestsApi.withdrawAssignmentRequest(request.id).pipe(tap(() => this.load()));
  }
}
