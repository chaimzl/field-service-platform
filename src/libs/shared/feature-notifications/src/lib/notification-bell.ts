import { CdkConnectedOverlay, CdkOverlayOrigin } from '@angular/cdk/overlay';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import type { UserNotification } from '@field-service/shared/api-models';
import { Icon } from '@field-service/shared/ui-design-system';
import { NOTIFICATION_TARGET, NotificationsStore } from '@field-service/shared/data-access-notifications';
import { NotificationList } from './notification-list';

/**
 * The bell in the top bar: unread counter, and a popover with the notification list.
 * Content placed inside the element is shown at the bottom of the popover.
 *
 * עברית: הפעמון שבסרגל העליון: מונה התראות שלא נקראו, וחלונית צפה עם רשימת ההתראות.
 * תוכן שמוצב בתוך האלמנט מוצג בתחתית החלונית.
 */
@Component({
  selector: 'fs-notification-bell',
  imports: [CdkConnectedOverlay, CdkOverlayOrigin, Icon, NotificationList],
  template: `
    <button
      type="button"
      cdkOverlayOrigin
      #bell="cdkOverlayOrigin"
      class="relative grid size-9 place-items-center rounded-md text-bar-ink-2 hover:bg-bar-2 hover:text-bar-ink"
      aria-label="התראות"
      [attr.aria-expanded]="open()"
      (click)="open.set(!open())"
    >
      <fs-icon name="bell" class="size-[19px]" />
      @if (store.unreadCount(); as count) {
        <span
          class="data-text absolute -end-1.5 -top-1 min-w-4 rounded-full bg-crit px-1 text-center text-[10px] leading-4 font-semibold text-white"
        >
          {{ count }}
        </span>
      }
    </button>

    <ng-template
      cdkConnectedOverlay
      [cdkConnectedOverlayOrigin]="bell"
      [cdkConnectedOverlayOpen]="open()"
      [cdkConnectedOverlayHasBackdrop]="true"
      cdkConnectedOverlayBackdropClass="cdk-overlay-transparent-backdrop"
      [cdkConnectedOverlayOffsetY]="8"
      (backdropClick)="open.set(false)"
      (detach)="open.set(false)"
    >
      <div
        class="flex max-h-[70vh] w-[400px] max-w-[calc(100vw-2rem)] animate-pop flex-col overflow-hidden rounded-[14px] border border-line-strong bg-surface text-ink shadow-popover"
      >
        <div class="flex shrink-0 items-center justify-between border-b border-line px-4 py-3">
          <h3 class="text-sm font-semibold">התראות</h3>
          <button type="button" class="text-xs font-medium text-accent" (click)="store.markAllRead()">סימון הכל כנקרא</button>
        </div>
        <fs-notification-list class="flex-1 overflow-y-auto" (selected)="openNotification($event)" />
        <div class="shrink-0 border-t border-line bg-canvas"><ng-content /></div>
      </div>
    </ng-template>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NotificationBell {
  protected readonly store = inject(NotificationsStore);
  private readonly router = inject(Router);
  private readonly targetFor = inject(NOTIFICATION_TARGET);

  protected readonly open = signal(false);

  protected openNotification(notification: UserNotification): void {
    this.open.set(false);
    const target = this.targetFor(notification);
    if (target) void this.router.navigate(target);
  }
}
