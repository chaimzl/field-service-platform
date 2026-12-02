import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import type { StatusChange } from '@field-service/shared/api-models';
import { TimePipe } from '@field-service/shared/ui-design-system';
import { STATUS_LABELS } from '@field-service/shared/util-events';

/**
 * Joins a one-letter Hebrew prefix ("מ", "ל") to a name. Hebrew names take it directly ("ממוקד 106");
 * a name that starts with a Latin letter or a digit needs a hyphen ("מ-SCADA").
 *
 * עברית: מצרף תחילית עברית של אות אחת לשם. שם עברי מקבל אותה ישירות;
 * שם שמתחיל באות לטינית או בספרה צריך מקף אחרי התחילית.
 */
function withPrefix(prefix: string, name: string): string {
  const startsWithHebrew = /^[א-ת]/.test(name);
  return startsWithHebrew ? prefix + name : prefix + '-' + name;
}

/** One line of text for a status change, for example "חדש ← מוקצה · ליוסי אברהם". */
export function describeStatusChange(change: StatusChange, sourceName: string): string {
  const parts: string[] = [];

  if (change.from == null) {
    parts.push(`${STATUS_LABELS[change.to]} · נקלט ${withPrefix('מ', sourceName)}`);
  } else if (change.previousAssignee && change.assignee) {
    parts.push(`העברה ${withPrefix('מ', change.previousAssignee.name)} ${withPrefix('ל', change.assignee.name)}`);
    if (change.from !== change.to) parts.push(`${STATUS_LABELS[change.from]} ← ${STATUS_LABELS[change.to]}`);
  } else {
    parts.push(`${STATUS_LABELS[change.from]} ← ${STATUS_LABELS[change.to]}`);
    if (change.assignee) parts.push(withPrefix('ל', change.assignee.name));
  }

  if (change.note) parts.push(change.note);
  return parts.join(' · ');
}

/**
 * The status history of an event as a timeline, newest first.
 * עברית: היסטוריית הסטטוסים של אירוע כציר זמן, מהחדש לישן.
 */
@Component({
  selector: 'fs-status-history',
  imports: [TimePipe],
  template: `
    <ol class="text-[12.5px] leading-relaxed">
      @for (entry of entries(); track entry.id; let last = $last) {
        <li class="relative ps-[22px] pb-3.5 last:pb-0">
          <span class="absolute start-[3px] top-1.5 size-2 rounded-full bg-accent"></span>
          @if (!last) {
            <span class="absolute start-[7px] top-[17px] bottom-0.5 w-px bg-line"></span>
          }
          <div class="flex flex-wrap items-baseline gap-x-2">
            <span class="data-text text-[11.5px] text-ink-3">{{ entry.at | fsTime: true }}</span>
            <span>{{ entry.text }}</span>
          </div>
          <div class="caption">{{ entry.actorName }}</div>
        </li>
      }
    </ol>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class StatusHistory {
  readonly history = input.required<StatusChange[]>();
  readonly sourceName = input.required<string>();

  protected readonly entries = computed(() =>
    this.history()
      .map((change) => ({
        id: change.id,
        at: change.at,
        text: describeStatusChange(change, this.sourceName()),
        actorName: change.actor?.name ?? 'מערכת',
      }))
      .reverse(),
  );
}
