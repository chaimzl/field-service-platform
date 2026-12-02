import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { FieldEvent } from '@field-service/shared/api-models';
import { Avatar, Icon, TimePipe } from '@field-service/shared/ui-design-system';
import { PriorityFlag, StatusPill } from '@field-service/shared/ui-events';

/**
 * One event in the dispatcher's queue. Clicking it opens the event screen.
 * עברית: אירוע אחד בתור (queue) של הסדרן. לחיצה עליו פותחת את מסך האירוע.
 */
@Component({
  selector: 'fs-event-queue-row',
  imports: [RouterLink, Avatar, Icon, PriorityFlag, StatusPill, TimePipe],
  template: `
    <a
      class="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3 border-b border-line px-4 py-3"
      [class]="selected() ? 'bg-accent-soft' : 'hover:bg-surface-2'"
      [attr.aria-current]="selected() ? 'true' : null"
      [routerLink]="['/events', event().id]"
    >
      <span class="block min-w-0">
        <span class="flex items-center gap-2">
          <span class="data-text text-[11.5px] text-ink-3">{{ event().id }}</span>
          @if (event().priority) {
            <fs-priority-flag />
          }
          @if (justArrived()) {
            <span class="inline-flex h-[18px] items-center rounded bg-crit-soft px-1.5 text-[10.5px] font-semibold text-crit">
              נכנס עכשיו
            </span>
          }
          @if (hasPendingRequest()) {
            <span class="flex items-center gap-1 text-[11px] font-medium text-violet">
              <fs-icon name="flag" class="size-3" />בקשה
            </span>
          }
        </span>
        <span class="mt-0.5 block truncate text-[13.5px] font-medium">{{ event().title }}</span>
        <span class="mt-0.5 block truncate text-xs text-ink-3">{{ event().source.name }} · {{ event().location.address }}</span>
      </span>

      <span class="flex flex-col items-end gap-2">
        <fs-status-pill [status]="event().status" />

        @if (event().closedAt; as closedAt) {
          <span class="caption data-text">{{ closedAt | fsTime }}</span>
        } @else if (event().assignee; as assignee) {
          <span class="flex items-center gap-1.5 text-xs text-ink-2">
            <fs-avatar size="sm" [userId]="assignee.id" [name]="assignee.name" />
            @if (event().unreadMessages; as unread) {
              <span
                class="inline-flex h-[18px] items-center gap-0.5 rounded bg-accent-soft px-1.5 text-[10.5px] font-semibold text-accent"
              >
                <fs-icon name="msg" class="size-3" />{{ unread }}
              </span>
            }
          </span>
        }
      </span>
    </a>
  `,
  host: { class: 'block' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EventQueueRow {
  readonly event = input.required<FieldEvent>();
  readonly selected = input(false);
  readonly justArrived = input(false);
  readonly hasPendingRequest = input(false);
}
