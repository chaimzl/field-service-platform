import { Injectable } from '@angular/core';
import type { EventStatus, FieldEventDetails, Message } from '@field-service/shared/api-models';
import { STATUS_LABELS } from '@field-service/shared/util-events';
import Dexie, { type Table } from 'dexie';

/**
 * A message in the local copy. `pending` marks one that was written here and not sent yet.
 * עברית: הודעה בעותק המקומי (local copy). pending מסמן הודעה שנכתבה כאן ועוד לא נשלחה.
 */
export type LocalMessage = Message & { pending?: boolean };

/**
 * An event as kept on the device: the server's details, possibly with local changes waiting to be sent.
 * עברית: אירוע כפי שהוא שמור במכשיר: הפרטים מהשרת, אולי עם שינויים מקומיים שממתינים לשליחה.
 */
export type LocalEvent = Omit<FieldEventDetails, 'messages'> & { messages: LocalMessage[] };

/**
 * A command the technician gave that the server has not confirmed yet.
 * עברית: פקודה (command) שהטכנאי נתן והשרת עוד לא אישר.
 */
export type OutboxCommand =
  | {
      kind: 'transition';
      eventId: string;
      to: EventStatus;
      /**
       * The event's assignment number when the technician gave the command. The server refuses the
       * command if the event was assigned again since - also when it came back to this technician.
       * עברית: מספר ההקצאה (assignment number) של האירוע כשהטכנאי נתן את הפקודה. השרת דוחה את
       * הפקודה אם האירוע הוקצה שוב מאז - גם אם הוא חזר לאותו טכנאי.
       */
      assignment: number;
    }
  | { kind: 'message'; eventId: string; text: string }
  | { kind: 'acknowledge'; eventId: string };

export type OutboxEntry = OutboxCommand & {
  /**
   * Auto-incremented by IndexedDB; commands are replayed in this order.
   * עברית: מספר רץ ש-IndexedDB מקצה אוטומטית; הפקודות משודרות מחדש בסדר הזה.
   */
  seq?: number;
  /**
   * Sent as the Idempotency-Key, so a command that is retried is applied once.
   * עברית: נשלח כ-Idempotency-Key, כדי שפקודה שנשלחת שוב תבוצע פעם אחת.
   */
  id: string;
  createdAt: string;
};

/**
 * A queued command in words, for the list of changes that wait to be sent.
 * עברית: פקודה שבתור, במילים, עבור רשימת השינויים שממתינים לשליחה.
 */
export function describeCommand(command: OutboxCommand): string {
  switch (command.kind) {
    case 'transition':
      return `עדכון סטטוס ל"${STATUS_LABELS[command.to]}"`;
    case 'message':
      return 'שליחת הודעה';
    case 'acknowledge':
      return 'אישור קבלת האירוע';
  }
}

/**
 * A queued command the server refused when it was finally sent. Shown to the technician.
 * עברית: פקודה מהתור שהשרת דחה (refused) כשנשלחה לבסוף. מוצגת לטכנאי.
 */
export interface SyncIssue {
  id: string;
  eventId: string;
  /**
   * What the technician tried to do, in words.
   * עברית: מה הטכנאי ניסה לעשות, במילים.
   */
  action: string;
  /**
   * Why the server refused.
   * עברית: למה השרת דחה.
   */
  reason: string;
  createdAt: string;
}

const OWNER_KEY = 'ownerUserId';

/**
 * The technician's data on the device (IndexedDB, through Dexie).
 * Screens read from here, never straight from the network, so the app works without reception.
 *
 * עברית: הנתונים של הטכנאי במכשיר (IndexedDB, דרך Dexie).
 * המסכים קוראים מכאן ולעולם לא ישירות מהרשת, ולכן האפליקציה עובדת גם בלי קליטה.
 */
@Injectable({ providedIn: 'root' })
export class TechnicianDb extends Dexie {
  readonly events!: Table<LocalEvent, string>;
  readonly outbox!: Table<OutboxEntry, number>;
  readonly issues!: Table<SyncIssue, string>;
  private readonly settings!: Table<{ key: string; value: string }, string>;

  constructor() {
    super('field-service-technician');
    this.version(1).stores({
      events: 'id',
      outbox: '++seq, eventId',
      issues: 'id, eventId',
      settings: 'key',
    });
  }

  /**
   * Makes sure the device holds only this user's data: another technician's copy is erased first.
   * עברית: מוודא שהמכשיר מחזיק רק את הנתונים של המשתמש הזה: עותק של טכנאי אחר נמחק קודם.
   */
  async prepareFor(userId: string): Promise<void> {
    const owner = await this.settings.get(OWNER_KEY);
    if (owner?.value !== userId) {
      await this.clearUserData();
      await this.settings.put({ key: OWNER_KEY, value: userId });
    }
  }

  /**
   * Erases everything, for example on sign-out.
   * עברית: מוחק הכול, למשל ביציאה מהמערכת.
   */
  async clearUserData(): Promise<void> {
    await this.transaction('rw', this.events, this.outbox, this.issues, this.settings, async () => {
      await Promise.all([this.events.clear(), this.outbox.clear(), this.issues.clear(), this.settings.clear()]);
    });
  }
}
