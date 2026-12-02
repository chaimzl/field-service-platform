import { ChangeDetectionStrategy, Component } from '@angular/core';
import { Icon } from '@field-service/shared/ui-design-system';

/**
 * The "priority" label of an event a dispatcher marked.
 * עברית: תווית העדיפות (priority) של אירוע שסדרן סימן.
 */
@Component({
  selector: 'fs-priority-flag',
  imports: [Icon],
  template: `<fs-icon name="up" class="size-3" />עדיפות`,
  host: {
    class:
      'inline-flex h-[22px] shrink-0 items-center gap-1 rounded border border-high bg-high-soft px-2 text-[11.5px] font-semibold whitespace-nowrap text-high',
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PriorityFlag {}
