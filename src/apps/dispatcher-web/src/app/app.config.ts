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
    // HttpClient repeats the XSRF-TOKEN cookie in a header on every call that changes something,
    // which is what the server asks for (see "Session" in contract/openapi.yaml).
    // עברית: HttpClient חוזר על ה-cookie בשם XSRF-TOKEN בתוך header בכל קריאה שמשנה משהו,
    // וזה מה שהשרת דורש (ראו "Session" ב-contract/openapi.yaml).
    provideHttpClient(withInterceptors([authInterceptor])),
    { provide: APP_ROLE, useValue: 'dispatcher' },
    { provide: NOTIFICATION_TARGET, useValue: dispatcherNotificationTarget },

    // The console works online only. The service worker is here for Web Push:
    // a new event must reach the dispatcher even when the browser tab is closed.
    // עברית: הקונסולה עובדת רק עם חיבור. ה-service worker נמצא כאן בשביל Web Push:
    // אירוע חדש חייב להגיע לסדרן גם כשלשונית הדפדפן סגורה.
    provideServiceWorker('ngsw-worker.js', { enabled: !isDevMode(), registrationStrategy: 'registerWhenStable:30000' }),
  ],
};
