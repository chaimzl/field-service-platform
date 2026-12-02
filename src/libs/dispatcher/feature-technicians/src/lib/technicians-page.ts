import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { DispatchStore } from '@field-service/dispatcher/data-access-dispatch';
import { Avatar } from '@field-service/shared/ui-design-system';
import { TechnicianConnection, TechnicianEvents, TechnicianPush } from './technician-cells';

/**
 * The technicians dashboard: who is connected, who can be reached while the app is closed,
 * and which events each technician is handling.
 *
 * עברית: לוח הטכנאים (dashboard): מי מחובר, למי אפשר להגיע כשהאפליקציה סגורה,
 * ובאילו אירועים כל טכנאי מטפל.
 */
@Component({
  selector: 'fs-technicians-page',
  imports: [Avatar, TechnicianConnection, TechnicianEvents, TechnicianPush],
  templateUrl: './technicians-page.html',
  host: { class: 'block h-full overflow-y-auto' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TechniciansPage {
  private readonly store = inject(DispatchStore);

  protected readonly rows = computed(() => {
    const eventsByTechnician = this.store.activeEventsByTechnician();
    return this.store.technicians().map((technician) => ({
      technician,
      activeEvents: eventsByTechnician.get(technician.id) ?? [],
    }));
  });

  protected readonly onlineCount = computed(() => this.store.technicians().filter((t) => t.online).length);
  protected readonly offlineCount = computed(() => this.store.technicians().length - this.onlineCount());
  protected readonly withoutPushCount = computed(() => this.store.technicians().filter((t) => !t.pushRegistered).length);
}
