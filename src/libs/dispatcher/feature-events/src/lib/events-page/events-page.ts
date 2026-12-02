import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { DispatchStore } from '@field-service/dispatcher/data-access-dispatch';
import { EventQueue } from '../event-queue/event-queue';
import { TechniciansRail } from '../technicians-rail/technicians-rail';

/**
 * The dispatcher's main screen: the event queue, the open event (a child route) and the technicians rail.
 * On a phone there is room for one pane, so the queue gives way to the event once one is open.
 *
 * עברית: המסך הראשי של הסדרן: תור האירועים, האירוע הפתוח (נתיב-בן) ורשימת הטכנאים שבצד (technicians rail).
 * בטלפון יש מקום לחלונית אחת, ולכן התור מפנה את מקומו לאירוע ברגע שנפתח אחד.
 */
@Component({
  selector: 'fs-events-page',
  imports: [RouterOutlet, EventQueue, TechniciansRail],
  template: `
    <fs-event-queue class="border-line md:border-e" [class.max-md:hidden]="eventIsOpen()" />

    <section class="min-h-0 min-w-0 bg-canvas" [class.max-md:hidden]="!eventIsOpen()">
      <router-outlet />
    </section>

    <aside class="hidden min-h-0 overflow-y-auto border-s border-line bg-surface xl:block">
      <fs-technicians-rail />
    </aside>
  `,
  host: {
    class:
      'grid h-full grid-rows-[minmax(0,1fr)] md:grid-cols-[340px_minmax(0,1fr)] lg:grid-cols-[380px_minmax(0,1fr)] xl:grid-cols-[380px_minmax(0,1fr)_272px]',
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EventsPage {
  private readonly store = inject(DispatchStore);

  protected readonly eventIsOpen = computed(() => this.store.openEventId() !== null);
}
