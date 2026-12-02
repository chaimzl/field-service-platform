import { computed, inject, Injectable, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import type { EventStatus, StatusChange } from '@field-service/shared/api-models';
import { AuthStore } from '@field-service/shared/util-auth';
import { liveQuery } from 'dexie';
import { from } from 'rxjs';
import { TechnicianDb, type LocalEvent, type LocalMessage, type OutboxCommand } from './db/technician-db';
import { SyncEngine } from './sync-engine/sync-engine';

/**
 * The technician's events, read from the local database.
 *
 * Every command works the same way, online or not:
 *  1. the change is written to the local copy, so the screen updates at once
 *  2. the command is added to the outbox
 *  3. a sync is requested; it sends the outbox as soon as there is reception
 *
 * עברית: האירועים של הטכנאי, נקראים מבסיס הנתונים המקומי.
 * כל פקודה עובדת באותה דרך, עם קליטה או בלעדיה:
 * 1. השינוי נכתב לעותק המקומי, כך שהמסך מתעדכן מיד
 * 2. הפקודה נוספת לתור היוצא (outbox)
 * 3. מתבקש סנכרון; הוא שולח את התור ברגע שיש קליטה
 */
@Injectable({ providedIn: 'root' })
export class TechnicianEventsStore {
  private readonly db = inject(TechnicianDb);
  private readonly sync = inject(SyncEngine);
  private readonly user = inject(AuthStore).user;

  // liveQuery re-runs the query whenever the tables it read change, from this tab or another.
  // עברית: liveQuery מריץ את השאילתה מחדש בכל פעם שהטבלאות שקראה משתנות, מהלשונית הזו או מאחרת.
  private readonly localEvents = toSignal(from(liveQuery(() => this.db.events.toArray())), { initialValue: [] });
  readonly outbox = toSignal(from(liveQuery(() => this.db.outbox.orderBy('seq').toArray())), { initialValue: [] });
  readonly issues = toSignal(from(liveQuery(() => this.db.issues.toArray())), { initialValue: [] });

  /**
   * New assignments first, then priority events, then the most recently assigned.
   * עברית: הקצאות חדשות ראשונות, אחריהן אירועים בעדיפות, ואחריהם אלה שהוקצו לאחרונה.
   */
  readonly events = computed(() => [...this.localEvents()].sort(byAttentionNeeded));

  /**
   * The id of the event open on the event screen, so the list can highlight it.
   * עברית: מזהה האירוע הפתוח במסך האירוע, כדי שהרשימה תוכל להדגיש אותו.
   */
  readonly openEventId = signal<string | null>(null);
  readonly openEvent = computed(() => this.localEvents().find((e) => e.id === this.openEventId()) ?? null);

  /**
   * Ids of events that have a change waiting to be sent.
   * עברית: מזהי אירועים שיש להם שינוי שממתין לשליחה (pending).
   */
  readonly eventIdsWithPendingChanges = computed(() => new Set(this.outbox().map((entry) => entry.eventId)));

  /**
   * Marks a newly assigned event as seen.
   * עברית: מסמן אירוע שהוקצה זה עתה כאירוע שנראה (acknowledge).
   */
  async acknowledge(event: LocalEvent): Promise<void> {
    if (event.acknowledged) return;
    await this.apply(event.id, { acknowledged: true }, { kind: 'acknowledge', eventId: event.id });
  }

  async changeStatus(event: LocalEvent, to: EventStatus): Promise<void> {
    const change: StatusChange = {
      id: crypto.randomUUID(),
      at: new Date().toISOString(),
      from: event.status,
      to,
      actor: this.currentUser(),
      assignee: null,
      previousAssignee: null,
      note: null,
    };
    await this.apply(
      event.id,
      { status: to, history: [...event.history, change] },
      { kind: 'transition', eventId: event.id, to, assignment: event.assignmentNumber },
    );
  }

  async sendMessage(event: LocalEvent, text: string): Promise<void> {
    const message: LocalMessage = {
      id: crypto.randomUUID(),
      eventId: event.id,
      sender: this.currentUser(),
      senderRole: 'technician',
      text,
      sentAt: new Date().toISOString(),
      pending: true,
    };
    await this.apply(event.id, { messages: [...event.messages, message] }, { kind: 'message', eventId: event.id, text });
  }

  async dismissIssue(issueId: string): Promise<void> {
    await this.db.issues.delete(issueId);
  }

  /**
   * Writes the local change and its outbox entry together, then asks for a sync.
   * עברית: כותב את השינוי המקומי ואת הרשומה שלו בתור היוצא יחד, ואז מבקש סנכרון.
   */
  private async apply(eventId: string, localChange: Partial<LocalEvent>, command: OutboxCommand): Promise<void> {
    await this.db.transaction('rw', this.db.events, this.db.outbox, async () => {
      await this.db.events.update(eventId, localChange);
      await this.db.outbox.add({ ...command, id: crypto.randomUUID(), createdAt: new Date().toISOString() });
    });
    void this.sync.sync();
  }

  private currentUser(): { id: string; name: string } {
    const user = this.user();
    return { id: user?.id ?? '', name: user?.name ?? '' };
  }
}

function byAttentionNeeded(a: LocalEvent, b: LocalEvent): number {
  if (a.acknowledged !== b.acknowledged) return a.acknowledged ? 1 : -1;
  if (a.priority !== b.priority) return a.priority ? -1 : 1;
  return (b.assignedAt ?? '').localeCompare(a.assignedAt ?? '');
}
