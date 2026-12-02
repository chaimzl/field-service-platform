import { ChangeDetectionStrategy, Component, computed, effect, inject, input, OnDestroy, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { NotificationsStore } from '@field-service/shared/data-access-notifications';
import { EmptyState, Icon, TimePipe } from '@field-service/shared/ui-design-system';
import {
  EventChat,
  EventDescription,
  EventFieldList,
  EventMap,
  PriorityFlag,
  StatusHistory,
  StatusPill,
  StatusStepper,
} from '@field-service/shared/ui-events';
import { AuthStore } from '@field-service/shared/util-auth';
import { isActive } from '@field-service/shared/util-events';
import { TechnicianEventsStore } from '@field-service/technician/data-access-offline';
import { ExecutionActions } from './execution-actions';

/**
 * The technician's screen for one event: what happened and where, the status buttons,
 * the conversation with the dispatcher and the status history. Everything is read from
 * the local copy, so the screen also opens without reception.
 *
 * עברית: מסך האירוע (event screen) של הטכנאי: מה קרה ואיפה, כפתורי הסטטוס,
 * השיחה עם הסדרן והיסטוריית הסטטוסים. הכול נקרא מהעותק המקומי,
 * ולכן המסך נפתח גם בלי קליטה.
 */
@Component({
  selector: 'fs-event-execution-page',
  imports: [
    RouterLink,
    EmptyState,
    EventChat,
    EventDescription,
    EventFieldList,
    EventMap,
    ExecutionActions,
    Icon,
    PriorityFlag,
    StatusHistory,
    StatusPill,
    StatusStepper,
    TimePipe,
  ],
  templateUrl: './event-execution-page.html',
  host: { class: 'flex h-full flex-col' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EventExecutionPage implements OnDestroy {
  private readonly store = inject(TechnicianEventsStore);
  private readonly notifications = inject(NotificationsStore);

  readonly eventId = input.required<string>();

  protected readonly openEvent = this.store.openEvent;
  protected readonly currentUserId = inject(AuthStore).user()?.id ?? '';

  protected readonly hasPendingChanges = computed(() => this.store.eventIdsWithPendingChanges().has(this.eventId()));

  protected readonly chatReadOnlyReason = computed(() => {
    const event = this.openEvent();
    return event && isActive(event) ? null : 'האירוע סגור. אין אפשרות לשלוח הודעות.';
  });

  constructor() {
    effect(() => {
      const eventId = this.eventId();
      untracked(() => {
        this.store.openEventId.set(eventId);
        this.notifications.markEventRead(eventId);
      });
    });

    // Opening a newly assigned event is what tells the dispatcher that the technician saw it.
    // עברית: פתיחה של אירוע שהוקצה זה עתה היא מה שמודיע לסדרן שהטכנאי ראה אותו.
    effect(() => {
      const event = this.openEvent();
      if (event && !event.acknowledged) untracked(() => void this.store.acknowledge(event));
    });
  }

  ngOnDestroy(): void {
    this.store.openEventId.set(null);
  }

  protected sendMessage(text: string): void {
    const event = this.openEvent();
    if (event) void this.store.sendMessage(event, text);
  }
}
