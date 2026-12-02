import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import type { EventStatus } from '@field-service/shared/api-models';
import { STATUS_LABELS } from '@field-service/shared/util-events';

const STATUS_CLASSES: Record<EventStatus, string> = {
  new: 'border border-accent bg-accent-soft text-accent',
  assigned: 'bg-teal-soft text-teal',
  inProgress: 'bg-ok-soft text-ok',
  waitingForInfo: 'bg-med-soft text-med',
  done: 'bg-low-soft text-low',
  cancelled: 'bg-low-soft text-ink-3 line-through',
};

/**
 * The coloured status label of an event.
 * עברית: תווית הסטטוס הצבעונית של אירוע.
 */
@Component({
  selector: 'fs-status-pill',
  template: `
    <span class="size-1.5 rounded-full bg-current" [class.animate-pulse]="status() === 'inProgress'"></span>
    {{ label() }}
  `,
  host: {
    class: 'inline-flex h-[22px] shrink-0 items-center gap-1.5 rounded px-2 text-[11.5px] font-semibold whitespace-nowrap',
    '[class]': 'classes()',
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class StatusPill {
  readonly status = input.required<EventStatus>();

  protected readonly label = computed(() => STATUS_LABELS[this.status()]);
  protected readonly classes = computed(() => STATUS_CLASSES[this.status()]);
}
