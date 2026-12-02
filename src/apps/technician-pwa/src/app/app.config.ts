import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { ApplicationConfig, isDevMode, provideBrowserGlobalErrorListeners } from '@angular/core';
import { provideRouter, withComponentInputBinding } from '@angular/router';
import { provideServiceWorker } from '@angular/service-worker';
import { NOTIFICATION_TARGET } from '@field-service/shared/data-access-notifications';
import { APP_ROLE, authInterceptor } from '@field-service/shared/util-auth';
import { appRoutes } from './app.routes';
import { technicianNotificationTarget } from './notification-target';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(appRoutes, withComponentInputBinding()),
    provideHttpClient(withInterceptors([authInterceptor])),
    { provide: APP_ROLE, useValue: 'technician' },
    { provide: NOTIFICATION_TARGET, useValue: technicianNotificationTarget },

    // The service worker makes the app installable, keeps its files for use without reception,
    // and shows push notifications while the app is closed. The data itself lives in IndexedDB.
    provideServiceWorker('ngsw-worker.js', { enabled: !isDevMode(), registrationStrategy: 'registerWhenStable:30000' }),
  ],
};
