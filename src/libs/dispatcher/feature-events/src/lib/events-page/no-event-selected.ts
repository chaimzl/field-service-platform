import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { DispatchStore } from '@field-service/dispatcher/data-access-dispatch';
import { EmptyState } from '@field-service/shared/ui-design-system';

/**
 * Shown next to the queue until the dispatcher opens an event.
 * עברית: מוצג לצד התור עד שהסדרן פותח אירוע.
 */
@Component({
  selector: 'fs-no-event-selected',
  imports: [EmptyState],
  template: `
    <fs-empty-state icon="list" heading="בחרו אירוע מהרשימה">
      אירועים חדשים נכנסים לראש התור, אחרי אירועים שסומנו בעדיפות.
      @if (unassignedCount(); as count) {
        {{ count }} ממתינים להקצאה.
      } @else {
        אין אירועים שממתינים להקצאה.
      }
    </fs-empty-state>
  `,
  host: { class: 'grid h-full place-items-center' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NoEventSelected {
  private readonly store = inject(DispatchStore);

  protected readonly unassignedCount = computed(() => this.store.activeEvents().filter((e) => e.status === 'new').length);
}
