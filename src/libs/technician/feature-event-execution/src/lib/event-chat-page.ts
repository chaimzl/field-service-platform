import { ChangeDetectionStrategy, Component, computed, effect, inject, input, OnDestroy, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Icon } from '@field-service/shared/ui-design-system';
import { EventChat } from '@field-service/shared/ui-events';
import { AuthStore } from '@field-service/shared/util-auth';
import { isActive } from '@field-service/shared/util-events';
import { TechnicianEventsStore } from '@field-service/technician/data-access-offline';

/**
 * The conversation of one event as a full screen. Used on phones, where the keyboard needs the room.
 * עברית: השיחה של אירוע אחד כמסך מלא. משמש בטלפונים, שבהם המקלדת צריכה את המקום.
 */
@Component({
  selector: 'fs-event-chat-page',
  imports: [RouterLink, EventChat, Icon],
  template: `
    @if (openEvent(); as event) {
      <a class="flex shrink-0 items-center gap-1 border-b border-line px-4 py-2.5 text-[13px] font-medium text-accent" [routerLink]="['/events', event.id]">
        <fs-icon name="back" />חזרה ל-<span class="data-text">{{ event.id }}</span>
      </a>
      <fs-event-chat
        class="min-h-0 flex-1 rounded-none border-0"
        heading="שיחה עם הסדרן"
        placeholder="הודעה לסדרן"
        [messages]="event.messages"
        [currentUserId]="currentUserId"
        [readOnlyReason]="readOnlyReason()"
        (send)="store.sendMessage(event, $event)"
      />
    }
  `,
  host: { class: 'flex h-full flex-col' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EventChatPage implements OnDestroy {
  protected readonly store = inject(TechnicianEventsStore);

  readonly eventId = input.required<string>();

  protected readonly openEvent = this.store.openEvent;
  protected readonly currentUserId = inject(AuthStore).user()?.id ?? '';

  protected readonly readOnlyReason = computed(() => {
    const event = this.openEvent();
    return event && isActive(event) ? null : 'האירוע סגור. אין אפשרות לשלוח הודעות.';
  });

  constructor() {
    effect(() => {
      const eventId = this.eventId();
      untracked(() => this.store.openEventId.set(eventId));
    });
  }

  ngOnDestroy(): void {
    this.store.openEventId.set(null);
  }
}
