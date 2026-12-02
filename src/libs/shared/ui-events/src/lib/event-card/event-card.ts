import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import type { FieldEvent } from '@field-service/shared/api-models';
import { Icon, TimePipe } from '@field-service/shared/ui-design-system';
import { PriorityFlag } from '../priority-flag/priority-flag';
import { StatusPill } from '../status-pill/status-pill';

/**
 * An event as a card in the technician's lists. Extra content (a button, a note) is projected below the address.
 * `isNew` adds the "new for you" banner; `pendingSync` replaces the status with "waiting to be sent".
 *
 * עברית: אירוע ככרטיס ברשימות של הטכנאי. תוכן נוסף (כפתור, הערה) מוקרן מתחת לכתובת.
 * isNew מוסיף את פס 'חדש לך'; pendingSync מחליף את הסטטוס ב'ממתין לשליחה'.
 */
@Component({
  selector: 'fs-event-card',
  imports: [Icon, PriorityFlag, StatusPill, TimePipe],
  template: `
    @if (isNew()) {
      <div class="-mx-3.5 -mt-3.5 mb-3 flex items-center gap-1.5 rounded-t-[13px] bg-teal-soft px-3.5 py-1.5 text-xs font-semibold text-teal">
        <fs-icon name="bell" class="size-3.5" />חדש לך
        @if (event().assignedAt; as assignedAt) {
          · הוקצה <span class="data-text">{{ assignedAt | fsTime }}</span>
        }
      </div>
    }

    <div class="flex items-center gap-2">
      @if (event().priority) {
        <fs-priority-flag />
      }
      <span class="caption data-text">{{ event().id }}</span>
      <span class="ms-auto">
        @if (pendingSync()) {
          <span class="inline-flex h-[22px] items-center rounded bg-med-soft px-2 text-[11.5px] font-semibold text-med">ממתין לשליחה</span>
        } @else {
          <fs-status-pill [status]="event().status" />
        }
      </span>
    </div>

    <div class="mt-2 text-[15.5px] leading-snug font-semibold">{{ event().title }}</div>
    <div class="mt-1 flex items-center gap-1.5 text-[12.5px] text-ink-2">
      <fs-icon name="pin" class="size-3.5 text-ink-3" />
      <span class="truncate">{{ event().location.address }}</span>
    </div>

    <ng-content />
  `,
  host: {
    class: 'panel block p-3.5 text-start transition-colors',
    '[class]': 'stateClasses()',
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EventCard {
  readonly event = input.required<FieldEvent>();
  readonly isNew = input(false);
  readonly pendingSync = input(false);
  readonly selected = input(false);

  protected stateClasses(): string {
    const border = this.isNew() ? 'border-teal' : 'hover:border-line-strong';
    return this.selected() ? `${border} ring-2 ring-accent` : border;
  }
}
