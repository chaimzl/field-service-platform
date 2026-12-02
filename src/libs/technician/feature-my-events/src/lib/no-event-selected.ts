import { ChangeDetectionStrategy, Component } from '@angular/core';
import { EmptyState } from '@field-service/shared/ui-design-system';

/**
 * Shown next to the list on a wide screen until the technician opens an event.
 * עברית: מוצג לצד הרשימה במסך רחב, עד שהטכנאי פותח אירוע.
 */
@Component({
  selector: 'fs-no-event-selected',
  imports: [EmptyState],
  template: `<fs-empty-state icon="list" heading="בחרו אירוע מהרשימה">אירוע חדש מסומן עד שפותחים אותו.</fs-empty-state>`,
  host: { class: 'grid h-full place-items-center' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NoEventSelected {}
