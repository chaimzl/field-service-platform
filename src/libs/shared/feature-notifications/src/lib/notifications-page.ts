import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { Router } from '@angular/router';
import type { UserNotification } from '@field-service/shared/api-models';
import { NOTIFICATION_TARGET, NotificationsStore } from '@field-service/shared/data-access-notifications';
import { NotificationList } from './notification-list';

/**
 * The notifications as a full page, for apps that give them a tab of their own.
 * עברית: ההתראות כעמוד מלא, לאפליקציות שנותנות להן לשונית משלהן.
 */
@Component({
  selector: 'fs-notifications-page',
  imports: [NotificationList],
  template: `
    <header class="flex shrink-0 items-center justify-between border-b border-line px-4 py-3">
      <h1 class="text-base font-semibold">
        התראות <span class="data-text font-normal text-ink-3">{{ store.unreadCount() }}</span>
      </h1>
      <button type="button" class="text-[12.5px] font-medium text-accent" (click)="store.markAllRead()">סימון הכל כנקרא</button>
    </header>
    <fs-notification-list class="flex-1 overflow-y-auto" (selected)="open($event)" />
  `,
  host: { class: 'mx-auto flex h-full max-w-[720px] flex-col bg-surface' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NotificationsPage {
  protected readonly store = inject(NotificationsStore);
  private readonly router = inject(Router);
  private readonly targetFor = inject(NOTIFICATION_TARGET);

  protected open(notification: UserNotification): void {
    const target = this.targetFor(notification);
    if (target) void this.router.navigate(target);
  }
}
