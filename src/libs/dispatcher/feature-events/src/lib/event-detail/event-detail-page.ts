import { ChangeDetectionStrategy, Component, computed, effect, inject, input, OnDestroy, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { DispatchStore } from '@field-service/dispatcher/data-access-dispatch';
import { errorMessage } from '@field-service/shared/data-access-api';
import { NotificationsStore } from '@field-service/shared/data-access-notifications';
import { Alert, Avatar, Icon, TimePipe, ToastService } from '@field-service/shared/ui-design-system';
import {
  EventChat,
  EventDescription,
  EventMap,
  PriorityFlag,
  StatusHistory,
  StatusPill,
  StatusStepper,
} from '@field-service/shared/ui-events';
import { AuthStore } from '@field-service/shared/util-auth';
import { isActive } from '@field-service/shared/util-events';
import { EventActions } from './event-actions';
import { PendingRequestAlert } from './pending-request-alert';

/**
 * On a phone the lower part of the screen is split into tabs; on a wide screen everything is visible.
 * עברית: בטלפון החלק התחתון של המסך מחולק ללשוניות; במסך רחב הכול גלוי.
 */
type MobileTab = 'details' | 'chat' | 'history';

/**
 * The dispatcher's screen for one event. The event id comes from the route.
 * עברית: מסך האירוע (event screen) של הסדרן. מזהה האירוע מגיע מהנתיב (route).
 */
@Component({
  selector: 'fs-event-detail-page',
  imports: [
    Alert,
    Avatar,
    EventActions,
    EventChat,
    EventDescription,
    EventMap,
    Icon,
    PendingRequestAlert,
    PriorityFlag,
    RouterLink,
    StatusHistory,
    StatusPill,
    StatusStepper,
    TimePipe,
  ],
  templateUrl: './event-detail-page.html',
  host: { class: '@container/detail block h-full overflow-y-auto' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EventDetailPage implements OnDestroy {
  private readonly store = inject(DispatchStore);
  private readonly notifications = inject(NotificationsStore);
  private readonly toasts = inject(ToastService);

  readonly eventId = input.required<string>();

  protected readonly openEvent = this.store.openEvent;
  protected readonly currentUserId = inject(AuthStore).user()?.id ?? '';

  protected readonly mobileTab = signal<MobileTab>('details');
  protected readonly mobileTabs = computed(() => [
    { id: 'details' as MobileTab, label: 'מפה ומקור' },
    { id: 'chat' as MobileTab, label: `שיחה · ${this.openEvent()?.messages.length ?? 0}` },
    { id: 'history' as MobileTab, label: 'היסטוריה' },
  ]);

  protected readonly isActive = computed(() => {
    const event = this.openEvent();
    return event !== null && isActive(event);
  });

  protected readonly pendingRequests = computed(() => this.store.pendingRequests().filter((r) => r.eventId === this.eventId()));

  protected readonly assigneeOnline = computed(() => {
    const assigneeId = this.openEvent()?.assignee?.id;
    return this.store.technicians().find((t) => t.id === assigneeId)?.online ?? false;
  });

  /**
   * Why the dispatcher cannot write in the conversation, or null when they can.
   * עברית: למה הסדרן לא יכול לכתוב בשיחה, או null כשהוא יכול.
   */
  protected readonly chatReadOnlyReason = computed(() => {
    const event = this.openEvent();
    if (!event || !isActive(event)) return 'האירוע סגור. אין אפשרות לשלוח הודעות.';
    if (!event.assignee) return 'אין טכנאי מוקצה. אפשר לכתוב אחרי ההקצאה.';
    return null;
  });

  constructor() {
    // Load the event whenever the route points at another one.
    // עברית: טוענים את האירוע בכל פעם שהנתיב מצביע על אירוע אחר.
    effect(() => {
      const eventId = this.eventId();
      untracked(() => {
        this.store.openEventDetails(eventId);
        this.notifications.markEventRead(eventId);
        this.mobileTab.set('details');
      });
    });

    // Having the event open counts as reading its messages.
    // עברית: כשהאירוע פתוח על המסך, ההודעות שלו נחשבות כנקראו.
    effect(() => {
      const event = this.openEvent();
      if (event && event.unreadMessages > 0) untracked(() => this.store.markMessagesRead(event.id));
    });
  }

  ngOnDestroy(): void {
    this.store.closeEventDetails();
  }

  /**
   * On a phone only the chosen tab is shown; from the md breakpoint up every part is visible.
   * עברית: בטלפון מוצגת רק הלשונית שנבחרה; מנקודת השבירה md ומעלה כל החלקים גלויים.
   */
  protected hiddenOnPhoneUnless(tab: MobileTab): string {
    return this.mobileTab() === tab ? '' : 'max-md:hidden';
  }

  protected sendMessage(text: string): void {
    this.store.sendMessage(this.eventId(), text).subscribe({
      error: (error: unknown) => this.toasts.error(errorMessage(error)),
    });
  }
}
