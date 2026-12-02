import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { DispatchStore } from '@field-service/dispatcher/data-access-dispatch';
import { Avatar, TimeAgo } from '@field-service/shared/ui-design-system';

/**
 * The side list of technicians on the events screen: who is connected and how many events each one has.
 * עברית: רשימת הטכנאים שבצד מסך האירועים (technicians rail): מי מחובר וכמה אירועים יש לכל אחד.
 */
@Component({
  selector: 'fs-technicians-rail',
  imports: [RouterLink, Avatar, TimeAgo],
  templateUrl: './technicians-rail.html',
  host: { class: 'block' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TechniciansRail {
  private readonly store = inject(DispatchStore);

  protected readonly technicianCount = computed(() => this.store.technicians().length);

  private readonly rows = computed(() => {
    const eventsByTechnician = this.store.activeEventsByTechnician();
    return this.store.technicians().map((technician) => ({
      technician,
      activeEvents: eventsByTechnician.get(technician.id)?.length ?? 0,
    }));
  });

  protected readonly groups = computed(() => [
    { label: 'מחוברים', rows: this.rows().filter((r) => r.technician.online) },
    { label: 'לא מחוברים', rows: this.rows().filter((r) => !r.technician.online) },
  ]);
}
