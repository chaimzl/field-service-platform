import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { Icon, type IconName } from '../icon/icon';

/**
 * A centred icon, title and explanation for a list or pane with nothing to show. Extra content (a button) is projected.
 * עברית: אייקון, כותרת והסבר ממורכזים, לרשימה או לחלונית שאין בהן מה להציג. תוכן נוסף (כפתור) מוקרן פנימה.
 */
@Component({
  selector: 'fs-empty-state',
  imports: [Icon],
  template: `
    <span class="grid size-14 place-items-center rounded-2xl bg-accent-soft text-accent">
      <fs-icon [name]="icon()" class="size-7" />
    </span>
    <h2 class="text-lg font-semibold">{{ heading() }}</h2>
    <p class="max-w-[40ch] text-[13.5px] leading-relaxed text-ink-2"><ng-content /></p>
    <ng-content select="[emptyStateAction]" />
  `,
  host: { class: 'grid justify-items-center gap-3 p-8 text-center' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EmptyState {
  readonly icon = input.required<IconName>();
  readonly heading = input.required<string>();
}
