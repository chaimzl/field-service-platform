import { Route } from '@angular/router';
import { OPEN_NOTIFICATION_PATH, openNotificationGuard } from '@field-service/shared/data-access-notifications';
import { LoginPage } from '@field-service/shared/feature-login';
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
        path: 'events',
        title: 'אירועים · צומת',
        loadChildren: () => import('@field-service/dispatcher/feature-events').then((m) => m.eventsRoutes),
      },
      {
        path: 'technicians',
        title: 'טכנאים · צומת',
        loadComponent: () => import('@field-service/dispatcher/feature-technicians').then((m) => m.TechniciansPage),
      },
      {
        path: 'requests',
        title: 'בקשות · צומת',
        loadComponent: () => import('@field-service/dispatcher/feature-assignment-requests').then((m) => m.RequestsPage),
      },
    ],
  },
  { path: '**', redirectTo: '' },
];
