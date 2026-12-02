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
    // HttpClient repeats the XSRF-TOKEN cookie in a header on every call that changes something,
    // which is what the server asks for (see "Session" in contract/openapi.yaml).
    // עברית: HttpClient חוזר על ה-cookie בשם XSRF-TOKEN בתוך header בכל קריאה שמשנה משהו,
    // וזה מה שהשרת דורש (ראו "Session" ב-contract/openapi.yaml).
    provideHttpClient(withInterceptors([authInterceptor])),
    { provide: APP_ROLE, useValue: 'technician' },
    { provide: NOTIFICATION_TARGET, useValue: technicianNotificationTarget },

    // The service worker makes the app installable, keeps its files for use without reception,
    // and shows push notifications while the app is closed. The data itself lives in IndexedDB.
    // עברית: ה-service worker מאפשר להתקין את האפליקציה, שומר את הקבצים שלה לשימוש בלי קליטה,
    // ומציג התראות Push כשהאפליקציה סגורה. הנתונים עצמם נמצאים ב-IndexedDB.
    provideServiceWorker('ngsw-worker.js', { enabled: !isDevMode(), registrationStrategy: 'registerWhenStable:30000' }),
  ],
};
