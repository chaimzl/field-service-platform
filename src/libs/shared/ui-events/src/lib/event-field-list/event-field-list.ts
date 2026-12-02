import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import type { EventField } from '@field-service/shared/api-models';

/**
 * The values that arrived with an event (readings, tags) as a list of label and value. Abnormal values are red.
 * עברית: הערכים שהגיעו עם האירוע (קריאות חיישן, תגים) כרשימה של תווית וערך. ערכים חריגים מוצגים באדום.
 */
@Component({
  selector: 'fs-event-field-list',
  template: `
    <dl>
      @for (field of fields(); track field.label) {
        <div class="flex items-center justify-between gap-4 border-b border-line px-4 py-2.5 last:border-0">
          <dt class="text-[13px] text-ink-2">{{ field.label }}</dt>
          <dd class="text-[15px] font-semibold" [class.text-crit]="field.abnormal"><bdi>{{ field.value }}</bdi></dd>
        </div>
      }
    </dl>
  `,
  host: { class: 'panel block' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EventFieldList {
  readonly fields = input.required<EventField[]>();
}
