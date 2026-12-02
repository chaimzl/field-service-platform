import { ChangeDetectionStrategy, Component, inject, output } from '@angular/core';
import type { UserNotification } from '@field-service/shared/api-models';
import { Icon, TimeAgo } from '@field-service/shared/ui-design-system';
import { NotificationsStore } from '@field-service/shared/data-access-notifications';
import { NOTIFICATION_KINDS } from './notification-kinds';

/**
 * The list of the user's notifications. Emits the one that was clicked.
 * עברית: רשימת ההתראות של המשתמש. פולטת את ההתראה שנלחצה.
 */
@Component({
  selector: 'fs-notification-list',
  imports: [Icon, TimeAgo],
  template: `
    @for (notification of store.notifications(); track notification.id) {
      @let kind = kinds[notification.kind];

      <button
        type="button"
        class="flex w-full gap-3 border-b border-line px-4 py-3 text-start hover:bg-surface-2"
        [class.bg-accent-soft]="!notification.read"
        (click)="selected.emit(notification)"
      >
        <span class="grid size-8 shrink-0 place-items-center rounded-full" [class]="kind.badgeClasses">
          <fs-icon [name]="kind.icon" />
        </span>
        <span class="block min-w-0 flex-1">
          <span class="block truncate text-[13px] font-semibold">{{ notification.title }}</span>
          <span class="mt-0.5 block truncate text-[12.5px] text-ink-2">{{ notification.body }}</span>
          <fs-time-ago class="caption mt-1 block" [date]="notification.createdAt" />
        </span>
        @if (!notification.read) {
          <span class="mt-1.5 size-2 shrink-0 rounded-full bg-accent" aria-label="לא נקראה"></span>
        }
      </button>
    } @empty {
      <div class="caption p-8 text-center">אין התראות</div>
    }
  `,
  host: { class: 'block' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NotificationList {
  protected readonly store = inject(NotificationsStore);
  protected readonly kinds = NOTIFICATION_KINDS;

  readonly selected = output<UserNotification>();
}
