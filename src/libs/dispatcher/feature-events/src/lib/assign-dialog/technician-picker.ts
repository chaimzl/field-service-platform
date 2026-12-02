import { ChangeDetectionStrategy, Component, computed, input, model, signal } from '@angular/core';
import type { Technician } from '@field-service/shared/api-models';
import { Avatar, Icon } from '@field-service/shared/ui-design-system';

/**
 * Search, filter and choose one technician. Connected technicians with fewer active events come first.
 * עברית: חיפוש, סינון ובחירה של טכנאי אחד. טכנאים מחוברים עם פחות אירועים פעילים מופיעים ראשונים.
 */
@Component({
  selector: 'fs-technician-picker',
  imports: [Avatar, Icon],
  templateUrl: './technician-picker.html',
  host: { class: 'grid gap-3' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TechnicianPicker {
  readonly technicians = input.required<Technician[]>();
  /**
   * Number of active events of each technician, by technician id.
   * עברית: מספר האירועים הפעילים של כל טכנאי, לפי מזהה הטכנאי.
   */
  readonly activeEventCounts = input.required<ReadonlyMap<string, number>>();
  /**
   * The id of the chosen technician (two-way).
   * עברית: מזהה הטכנאי שנבחר (קישור דו-כיווני).
   */
  readonly selectedId = model<string | null>(null);

  protected readonly searchText = signal('');
  protected readonly onlineOnly = signal(false);

  protected readonly options = computed(() => {
    const search = this.searchText().trim();
    const counts = this.activeEventCounts();

    return this.technicians()
      .filter((t) => !this.onlineOnly() || t.online)
      .filter((t) => !search || t.name.includes(search))
      .map((technician) => ({ technician, activeEvents: counts.get(technician.id) ?? 0 }))
      .sort((a, b) => Number(b.technician.online) - Number(a.technician.online) || a.activeEvents - b.activeEvents);
  });
}
