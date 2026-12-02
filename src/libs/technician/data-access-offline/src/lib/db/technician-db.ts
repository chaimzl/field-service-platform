import { Injectable } from '@angular/core';
import type { EventStatus, FieldEventDetails, Message } from '@field-service/shared/api-models';
import { STATUS_LABELS } from '@field-service/shared/util-events';
import Dexie, { type Table } from 'dexie';

/** A message in the local copy. `pending` marks one that was written here and not sent yet. */
export type LocalMessage = Message & { pending?: boolean };

/** An event as kept on the device: the server's details, possibly with local changes waiting to be sent. */
export type LocalEvent = Omit<FieldEventDetails, 'messages'> & { messages: LocalMessage[] };

/** A command the technician gave that the server has not confirmed yet. */
export type OutboxCommand =
  | { kind: 'transition'; eventId: string; to: EventStatus }
  | { kind: 'message'; eventId: string; text: string }
  | { kind: 'acknowledge'; eventId: string };

export type OutboxEntry = OutboxCommand & {
  /** Auto-incremented by IndexedDB; commands are replayed in this order. */
  seq?: number;
  /** Sent as the Idempotency-Key, so a command that is retried is applied once. */
  id: string;
  createdAt: string;
};

/** A queued command in words, for the list of changes that wait to be sent. */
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

/** A queued command the server refused when it was finally sent. Shown to the technician. */
export interface SyncIssue {
  id: string;
  eventId: string;
  /** What the technician tried to do, in words. */
  action: string;
  /** Why the server refused. */
  reason: string;
  createdAt: string;
}

const OWNER_KEY = 'ownerUserId';

/**
 * The technician's data on the device (IndexedDB, through Dexie).
 * Screens read from here, never straight from the network, so the app works without reception.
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

  /** Makes sure the device holds only this user's data: another technician's copy is erased first. */
  async prepareFor(userId: string): Promise<void> {
    const owner = await this.settings.get(OWNER_KEY);
    if (owner?.value !== userId) {
      await this.clearUserData();
      await this.settings.put({ key: OWNER_KEY, value: userId });
    }
  }

  /** Erases everything, for example on sign-out. */
  async clearUserData(): Promise<void> {
    await this.transaction('rw', this.events, this.outbox, this.issues, this.settings, async () => {
      await Promise.all([this.events.clear(), this.outbox.clear(), this.issues.clear(), this.settings.clear()]);
    });
  }
}
