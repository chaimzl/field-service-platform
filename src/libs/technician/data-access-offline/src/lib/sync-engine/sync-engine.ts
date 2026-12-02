import { HttpErrorResponse } from '@angular/common/http';
import { effect, inject, Injectable, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { errorMessage, EventsService, MessagesService, RealtimeService } from '@field-service/shared/data-access-api';
import { firstValueFrom, merge } from 'rxjs';
import { Connectivity } from '../connectivity';
import { describeCommand, TechnicianDb, type OutboxEntry } from '../db/technician-db';

/**
 * Keeps the local copy and the server in step.
 *
 * One sync does two things, in this order:
 *  1. push - replay the commands waiting in the outbox, oldest first
 *  2. pull - replace the local events with the server's current version
 *
 * Pushing first matters: pulling earlier would overwrite local changes that were not sent yet.
 * A sync runs when a command is queued, when reception returns, and when the server announces a change.
 *
 * עברית: שומר את העותק המקומי (local copy) ואת השרת מתואמים.
 * סנכרון (sync) אחד עושה שני דברים, בסדר הזה:
 * 1. push - משדר מחדש את הפקודות שממתינות בתור היוצא (outbox), מהישנה לחדשה
 * 2. pull - מחליף את האירועים המקומיים בגרסה הנוכחית של השרת
 * חשוב לשלוח קודם: משיכה מוקדמת הייתה דורסת שינויים מקומיים שעוד לא נשלחו.
 * סנכרון רץ כשפקודה נכנסת לתור, כשהקליטה חוזרת, וכשהשרת מודיע על שינוי.
 */
@Injectable({ providedIn: 'root' })
export class SyncEngine {
  private readonly db = inject(TechnicianDb);
  private readonly eventsApi = inject(EventsService);
  private readonly messagesApi = inject(MessagesService);
  private readonly realtime = inject(RealtimeService);
  private readonly connectivity = inject(Connectivity);

  /**
   * The sync in progress, if any.
   * עברית: הסנכרון שרץ כרגע, אם יש.
   */
  private activeSync: Promise<void> | null = null;
  private requestedAgain = false;

  /**
   * When the local copy was last refreshed from the server.
   * עברית: מתי העותק המקומי רוענן לאחרונה מהשרת.
   */
  readonly lastSyncedAt = signal<Date | null>(null);

  constructor() {
    // Reception came back: send what waited and catch up.
    // עברית: הקליטה חזרה: שולחים את מה שחיכה ומתעדכנים.
    effect(() => {
      if (this.connectivity.online()) void this.sync();
    });

    // The server says that one of this technician's events changed, or is no longer theirs.
    // The message carries only the event's id; the sync reads the current state.
    // עברית: השרת מודיע שאחד האירועים של הטכנאי הזה השתנה, או שהוא כבר לא שלו.
    // ההודעה נושאת רק את מזהה האירוע; הסנכרון קורא את המצב הנוכחי.
    merge(this.realtime.on('EventChanged'), this.realtime.on('EventAccessRevoked'), this.realtime.connected)
      .pipe(takeUntilDestroyed())
      .subscribe(() => void this.sync());
  }

  /**
   * Brings the server and the local copy in step. Resolves when everything that was requested is done:
   * a call made while a sync is running does not start a second one, it asks the running sync to go again.
   *
   * עברית: מביא את השרת ואת העותק המקומי למצב מתואם. מסתיים כשכל מה שהתבקש בוצע:
   * קריאה שנעשית בזמן שסנכרון רץ אינה מתחילה סנכרון שני, אלא מבקשת מהסנכרון הרץ לרוץ שוב.
   */
  sync(): Promise<void> {
    if (this.activeSync) {
      this.requestedAgain = true;
      return this.activeSync;
    }

    this.activeSync = this.syncUntilSettled().finally(() => (this.activeSync = null));
    return this.activeSync;
  }

  private async syncUntilSettled(): Promise<void> {
    do {
      this.requestedAgain = false;
      await this.syncOnce();
    } while (this.requestedAgain);
  }

  private async syncOnce(): Promise<void> {
    if (!this.connectivity.online()) return;

    try {
      const everythingSent = await this.pushOutbox();
      if (everythingSent) await this.pullEvents();
    } catch {
      // The network dropped in the middle. The outbox is intact; the next sync continues from there.
      // עברית: הרשת נפלה באמצע. התור היוצא שלם; הסנכרון הבא ממשיך משם.
    }
  }

  /**
   * Replays the queued commands in order. Returns false if the network failed and commands remain.
   * עברית: משדר מחדש את הפקודות שבתור לפי הסדר. מחזיר false אם הרשת נכשלה ונשארו פקודות.
   */
  private async pushOutbox(): Promise<boolean> {
    const entries = await this.db.outbox.orderBy('seq').toArray();

    for (const entry of entries) {
      try {
        await this.send(entry);
      } catch (error) {
        // Without reception, or without a session, the commands stay in the outbox for the next sync.
        // עברית: בלי קליטה, או בלי סשן, הפקודות נשארות בתור היוצא לסנכרון הבא.
        if (neverReachedServer(error) || sessionEnded(error)) return false;

        // The server refused the command (for example the event was transferred meanwhile).
        // Drop it and tell the technician; the pull below restores the event's real state.
        // עברית: השרת דחה את הפקודה (למשל כי האירוע הועבר בינתיים).
        // מוחקים אותה ומודיעים לטכנאי; המשיכה (pull) שבהמשך מחזירה את האירוע למצבו האמיתי.
        await this.db.issues.put({
          id: entry.id,
          eventId: entry.eventId,
          action: describeCommand(entry),
          reason: refusalReason(error),
          createdAt: new Date().toISOString(),
        });
      }
      await this.db.outbox.delete(entry.seq as number);
    }
    return true;
  }

  private send(entry: OutboxEntry): Promise<unknown> {
    // The key lets the server recognise a command it already applied, if this replay is itself retried.
    // עברית: המפתח מאפשר לשרת לזהות פקודה שכבר ביצע, אם השידור החוזר עצמו נשלח שוב.
    const options = { headers: { 'Idempotency-Key': entry.id } };

    switch (entry.kind) {
      case 'transition':
        return firstValueFrom(this.eventsApi.transitionEvent(entry.eventId, { to: entry.to }, options));
      case 'message':
        return firstValueFrom(this.messagesApi.sendMessage(entry.eventId, { text: entry.text }, options));
      case 'acknowledge':
        // Acknowledging twice changes nothing, so it needs no idempotency key.
        // עברית: אישור קבלה (acknowledge) כפול לא משנה דבר, ולכן אינו צריך idempotency key.
        return firstValueFrom(this.eventsApi.acknowledgeEvent(entry.eventId));
    }
  }

  /**
   * Replaces the local events with the technician's active events as the server has them now.
   * עברית: מחליף את האירועים המקומיים באירועים הפעילים של הטכנאי כפי שהם בשרת כרגע.
   */
  private async pullEvents(): Promise<void> {
    const assigned = await firstValueFrom(this.eventsApi.listEvents({ state: 'active' }));
    const details = await Promise.all(assigned.map((event) => firstValueFrom(this.eventsApi.getEvent(event.id))));

    await this.db.transaction('rw', this.db.events, async () => {
      await this.db.events.clear();
      await this.db.events.bulkPut(details);
    });
    this.lastSyncedAt.set(new Date());
  }
}

/**
 * Why the server refused a queued command, in words the technician can act on.
 * עברית: למה השרת דחה פקודה מהתור, במילים שהטכנאי יכול לפעול לפיהן.
 */
function refusalReason(error: unknown): string {
  // By far the most common case: the dispatcher moved the event to someone else in the meantime.
  // עברית: המקרה הנפוץ ביותר בפער גדול: הסדרן העביר בינתיים את האירוע לטכנאי אחר.
  const noLongerAssigned = error instanceof HttpErrorResponse && error.status === 403;
  return noLongerAssigned ? 'האירוע כבר לא מוקצה לך.' : errorMessage(error);
}

/**
 * True when the server no longer knows the session (the cookie expired). The app returns to the
 * login page; what waits in the outbox is sent after the technician signs in again.
 * עברית: true כשהשרת כבר לא מכיר את הסשן (ה-cookie פג). האפליקציה חוזרת למסך הכניסה;
 * מה שממתין בתור היוצא נשלח אחרי שהטכנאי נכנס שוב.
 */
function sessionEnded(error: unknown): boolean {
  return error instanceof HttpErrorResponse && error.status === 401;
}

/**
 * True when the request failed before any answer came back, which is what being offline looks like.
 * עברית: true כשהבקשה נכשלה לפני שחזרה תשובה כלשהי, וכך נראה מצב של חוסר קליטה.
 */
function neverReachedServer(error: unknown): boolean {
  return error instanceof HttpErrorResponse && (error.status === 0 || error.status >= 502);
}
