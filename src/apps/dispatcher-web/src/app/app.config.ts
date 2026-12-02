import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { ApplicationConfig, isDevMode, provideBrowserGlobalErrorListeners } from '@angular/core';
import { provideRouter, withComponentInputBinding } from '@angular/router';
import { provideServiceWorker } from '@angular/service-worker';
import { NOTIFICATION_TARGET } from '@field-service/shared/data-access-notifications';
import { APP_ROLE, authInterceptor } from '@field-service/shared/util-auth';
import { appRoutes } from './app.routes';
import { dispatcherNotificationTarget } from './notification-target';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(appRoutes, withComponentInputBinding()),
    provideHttpClient(withInterceptors([authInterceptor])),
    { provide: APP_ROLE, useValue: 'dispatcher' },
    { provide: NOTIFICATION_TARGET, useValue: dispatcherNotificationTarget },

    // The console works online only. The service worker is here for Web Push:
    // a new event must reach the dispatcher even when the browser tab is closed.
    provideServiceWorker('ngsw-worker.js', { enabled: !isDevMode(), registrationStrategy: 'registerWhenStable:30000' }),
  ],
};
