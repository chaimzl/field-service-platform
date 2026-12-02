import { Route } from '@angular/router';
import { EventDetailPage } from './event-detail/event-detail-page';
import { EventsPage } from './events-page/events-page';
import { NoEventSelected } from './events-page/no-event-selected';

/**
 * `/events` shows the queue; `/events/EV-1873` opens that event next to it.
 * עברית: הנתיב /events מציג את התור; /events/EV-1873 פותח את האירוע הזה לצידו.
 */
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
