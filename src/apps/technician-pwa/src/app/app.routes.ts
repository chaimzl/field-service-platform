import { Route } from '@angular/router';
import { OPEN_NOTIFICATION_PATH, openNotificationGuard } from '@field-service/shared/data-access-notifications';
import { LoginPage } from '@field-service/shared/feature-login';
import { NotificationsPage } from '@field-service/shared/feature-notifications';
import { signedInGuard, signedOutGuard } from '@field-service/shared/util-auth';
import { Shell } from './shell/shell';

export const appRoutes: Route[] = [
  { path: 'login', component: LoginPage, canActivate: [signedOutGuard], title: 'כניסה · צומת' },
  { path: OPEN_NOTIFICATION_PATH, canActivate: [signedInGuard, openNotificationGuard], children: [] },
  {
    path: '',
    component: Shell,
    canActivate: [signedInGuard],
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'events' },
      {
        // The list stays on screen; the open event (from another feature library) is shown next to it.
        // עברית: הרשימה נשארת על המסך; האירוע הפתוח (מספריית feature אחרת) מוצג לצידה.
        path: 'events',
        title: 'האירועים שלי · צומת',
        loadComponent: () => import('@field-service/technician/feature-my-events').then((m) => m.MyEventsPage),
        children: [
          {
            path: '',
            loadComponent: () => import('@field-service/technician/feature-my-events').then((m) => m.NoEventSelected),
          },
          {
            path: ':eventId',
            loadComponent: () =>
              import('@field-service/technician/feature-event-execution').then((m) => m.EventExecutionPage),
          },
          {
            path: ':eventId/chat',
            loadComponent: () => import('@field-service/technician/feature-event-execution').then((m) => m.EventChatPage),
          },
        ],
      },
      {
        path: 'unassigned',
        title: 'אירועים פנויים · צומת',
        loadComponent: () =>
          import('@field-service/technician/feature-unassigned-events').then((m) => m.UnassignedEventsPage),
      },
      {
        path: 'notifications',
        title: 'התראות · צומת',
        component: NotificationsPage,
      },
      {
        path: 'profile',
        title: 'פרופיל · צומת',
        loadComponent: () => import('@field-service/technician/feature-profile').then((m) => m.ProfilePage),
      },
    ],
  },
  { path: '**', redirectTo: '' },
];
