import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import type { EventStatus, FieldEvent } from '@field-service/shared/api-models';
import { DispatchStore } from '@field-service/dispatcher/data-access-dispatch';
import { EmptyState, Icon } from '@field-service/shared/ui-design-system';
import { STATUS_LABELS } from '@field-service/shared/util-events';
import { EventQueueRow } from './event-queue-row';

/**
 * A filter chip: every active event, one active status, or the closed events.
 * עברית: שבב סינון: כל האירועים הפעילים, סטטוס פעיל אחד, או האירועים הסגורים.
 */
type QueueFilter = 'all' | 'closed' | EventStatus;

const STATUS_FILTERS: EventStatus[] = ['new', 'assigned', 'inProgress', 'waitingForInfo'];

/**
 * The list of events on the dispatcher's main screen, with search and status filters.
 * עברית: רשימת האירועים במסך הראשי של הסדרן, עם חיפוש וסינון לפי סטטוס.
 */
@Component({
  selector: 'fs-event-queue',
  imports: [EmptyState, EventQueueRow, Icon],
  templateUrl: './event-queue.html',
  host: { class: 'flex min-h-0 flex-col bg-surface' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EventQueue {
  protected readonly store = inject(DispatchStore);

  protected readonly filter = signal<QueueFilter>('all');
  protected readonly searchText = signal('');

  protected readonly chips = computed(() => {
    const active = this.store.activeEvents();
    const countOf = (status: EventStatus) => active.filter((e) => e.status === status).length;

    return [
      { filter: 'all' as QueueFilter, label: 'הכל', count: active.length },
      ...STATUS_FILTERS.map((status) => ({ filter: status as QueueFilter, label: STATUS_LABELS[status], count: countOf(status) })),
      { filter: 'closed' as QueueFilter, label: 'סגורים', count: this.store.closedEvents().length },
    ];
  });

  protected readonly visibleEvents = computed(() => {
    const filter = this.filter();
    const search = this.searchText().trim();

    let events = filter === 'closed' ? this.store.closedEvents() : this.store.activeEvents();
    if (filter !== 'all' && filter !== 'closed') events = events.filter((e) => e.status === filter);
    if (search) events = events.filter((e) => matchesSearch(e, search));
    return events;
  });

  protected readonly pendingRequestEventIds = computed(() => new Set(this.store.pendingRequests().map((r) => r.eventId)));
}

function matchesSearch(event: FieldEvent, search: string): boolean {
  return [event.id, event.title, event.location.address, event.source.name].some((text) => text.includes(search));
}
