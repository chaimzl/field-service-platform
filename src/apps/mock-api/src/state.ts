import type {
  AssignmentRequest,
  FieldEvent,
  FieldEventDetails,
  PushSubscriptionRequest,
  UserNotification,
  UserRole,
} from '@field-service/shared/api-models';
import { createSeedState } from './seed';

export interface MockUser {
  id: string;
  username: string;
  name: string;
  role: UserRole;
  /**
   * Shown on the technicians dashboard for users that "have a registered device" in the seed.
   * עברית: מוצג בלוח הטכנאים עבור משתמשים שב-seed רשום להם מכשיר.
   */
  pushDeviceName: string | null;
}

/**
 * An event as stored: the full details plus a per-user unread counter.
 * עברית: אירוע כפי שהוא שמור: כל הפרטים, ועוד מונה הודעות שלא נקראו לכל משתמש.
 */
export interface StoredEvent extends FieldEventDetails {
  unreadBy: Record<string, number>;
}

export interface StoredNotification extends UserNotification {
  userId: string;
}

export interface StoredPushSubscription extends PushSubscriptionRequest {
  userId: string;
}

export interface MockState {
  users: MockUser[];
  events: StoredEvent[];
  requests: AssignmentRequest[];
  notifications: StoredNotification[];
  pushSubscriptions: StoredPushSubscription[];
  lastSeenAt: Record<string, string>;
  simulatedOnline: Set<string>;
  /**
   * Result of each command that carried an Idempotency-Key, so a replay returns it unchanged.
   * עברית: התוצאה של כל פקודה שנשאה Idempotency-Key, כדי ששידור חוזר יחזיר אותה ללא שינוי.
   */
  handledIdempotencyKeys: Map<string, unknown>;
  nextEventNumber: number;
  nextId: number;
}

export const state: MockState = createSeedState();

export const nextId = (prefix: string) => `${prefix}${++state.nextId}`;

export const ACTIVE_STATUSES: FieldEvent['status'][] = ['new', 'assigned', 'inProgress', 'waitingForInfo'];
export const isActive = (event: FieldEvent) => ACTIVE_STATUSES.includes(event.status);

/**
 * Reporter contact details are for dispatchers only.
 * עברית: פרטי הקשר של המדווח מיועדים לסדרנים בלבד.
 */
const isReporterField = (label: string) => label.startsWith('מדווח');

/**
 * The event as one specific user is allowed to see it.
 * עברית: האירוע כפי שמשתמש מסוים רשאי לראות אותו.
 */
export function toEventFor(viewer: MockUser, stored: StoredEvent): FieldEvent {
  const { history: _history, messages: _messages, unreadBy, ...event } = stored;
  return {
    ...event,
    fields: viewer.role === 'dispatcher' ? event.fields : event.fields.filter((f) => !isReporterField(f.label)),
    unreadMessages: unreadBy[viewer.id] ?? 0,
  };
}

export function toEventDetailsFor(viewer: MockUser, stored: StoredEvent): FieldEventDetails {
  return { ...toEventFor(viewer, stored), history: stored.history, messages: stored.messages };
}

export const dispatchers = () => state.users.filter((u) => u.role === 'dispatcher');
export const technicians = () => state.users.filter((u) => u.role === 'technician');
