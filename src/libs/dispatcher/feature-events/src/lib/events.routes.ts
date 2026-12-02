import { Route } from '@angular/router';
import { EventDetailPage } from './event-detail/event-detail-page';
import { EventsPage } from './events-page/events-page';
import { NoEventSelected } from './events-page/no-event-selected';

/** `/events` shows the queue; `/events/EV-1873` opens that event next to it. */
export const eventsRoutes: Route[] = [
  {
    path: '',
    component: EventsPage,
    children: [
      { path: '', component: NoEventSelected },
      { path: ':eventId', component: EventDetailPage },
    ],
  },
];
