import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { Router } from '@angular/router';
import type { UserNotification } from '@field-service/shared/api-models';
import { Button, Icon } from '@field-service/shared/ui-design-system';
import { NOTIFICATION_TARGET, NotificationsStore } from '@field-service/shared/data-access-notifications';
import { NOTIFICATION_KINDS } from './notification-kinds';

/**
 * Notifications that arrive while the app is open, shown as cards that do not interrupt the work.
 * Place once, in the app shell.
 *
 * עברית: התראות שמגיעות בזמן שהאפליקציה פתוחה, מוצגות ככרטיסים שלא קוטעים את העבודה.
 * מציבים פעם אחת, במסגרת (shell) של האפליקציה.
 */
@Component({
  selector: 'fs-notification-toasts',
  imports: [Button, Icon],
  template: `
    @for (notification of store.liveToasts(); track notification.id) {
      <div
        class="pointer-events-auto animate-pop rounded-[14px] border border-line-strong bg-surface p-3.5 shadow-popover"
        role="status"
      >
        <div class="flex items-center gap-2 text-xs text-ink-2">
          <span class="size-2 rounded-full bg-ok"></span>
          {{ kinds[notification.kind].label }}
          <button type="button" class="ms-auto text-ink-3" aria-label="סגירה" (click)="store.dismissToast(notification.id)">
            <fs-icon name="x" />
          </button>
        </div>
        <div class="mt-2 text-sm leading-snug font-semibold">{{ notification.title }}</div>
        <div class="mt-0.5 truncate text-[12.5px] text-ink-3">{{ notification.body }}</div>
        @if (targetFor(notification)) {
          <button fsButton size="sm" type="button" class="mt-3" (click)="open(notification)">פתיחה</button>
        }
      </div>
    }
  `,
  host: {
    class: 'pointer-events-none fixed inset-x-4 top-16 z-50 grid gap-2 sm:inset-x-auto sm:end-4 sm:w-[340px]',
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NotificationToasts {
  protected readonly store = inject(NotificationsStore);
  private readonly router = inject(Router);
  protected readonly targetFor = inject(NOTIFICATION_TARGET);

  protected readonly kinds = NOTIFICATION_KINDS;

  protected open(notification: UserNotification): void {
    this.store.dismissToast(notification.id);
    const target = this.targetFor(notification);
    if (target) void this.router.navigate(target);
  }
}
