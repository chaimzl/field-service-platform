import { Injectable, signal } from '@angular/core';
import { HubConnection, HubConnectionBuilder, LogLevel } from '@microsoft/signalr';
import type {
  AssignmentRequestRef,
  EventRef,
  NotificationRef,
  TechnicianPresence,
} from '@field-service/shared/api-models';
import { Observable, Subject } from 'rxjs';

/**
 * What the server pushes over the hub (the payload types come from contract/openapi.json).
 * The messages are thin: they say what changed, by id. The store that hears one reads the data
 * through the REST API, where the server applies this user's permissions.
 *
 * עברית: מה שהשרת דוחף דרך ה-hub (טיפוסי ה-payload מגיעים מ-contract/openapi.json).
 * ההודעות רזות: הן אומרות מה השתנה, לפי מזהה. ה-store ששומע הודעה קורא את הנתונים
 * דרך ה-REST API, ושם השרת מחיל את ההרשאות של המשתמש הזה.
 */
export interface RealtimeMessages {
  EventCreated: EventRef;
  EventChanged: EventRef;
  EventAccessRevoked: EventRef;
  AssignmentRequestChanged: AssignmentRequestRef;
  TechnicianPresenceChanged: TechnicianPresence;
  NotificationAvailable: NotificationRef;
}

export type RealtimeState = 'disconnected' | 'connecting' | 'connected' | 'reconnecting';

/**
 * Relative to the app's base address, like the REST calls, so each app reaches the hub under its own prefix.
 * עברית: יחסי לכתובת הבסיס של האפליקציה, כמו קריאות ה-REST, כך שכל אפליקציה מגיעה ל-hub תחת הקידומת שלה.
 */
const HUB_URL = 'hubs/events';
const MAX_RETRY_DELAY_MS = 15_000;

/**
 * Waits longer after each failed attempt (1s, 2s, 4s ...) up to MAX_RETRY_DELAY_MS, and never gives up.
 * עברית: ממתין זמן ארוך יותר אחרי כל ניסיון שנכשל (שנייה, 2, 4 ...) עד MAX_RETRY_DELAY_MS, ולעולם אינו מוותר.
 */
const retryDelay = (attempt: number) => Math.min(1000 * 2 ** attempt, MAX_RETRY_DELAY_MS);

/**
 * The single SignalR connection of the app. The browser identifies the user with the session cookie.
 * `state` drives the connection indicator. `connected` fires every time the connection comes up,
 * the first time and after every drop; stores use it to reload, because whatever the server
 * sent while there was no connection is gone.
 *
 * עברית: חיבור ה-SignalR היחיד של האפליקציה. הדפדפן מזהה את המשתמש באמצעות ה-cookie של הסשן.
 * state מפעיל את מחוון החיבור. connected נורה בכל פעם שהחיבור עולה,
 * בפעם הראשונה ואחרי כל נפילה; ה-stores נטענים מחדש לפיו, כי מה שהשרת
 * שלח בזמן שלא היה חיבור אבד.
 */
@Injectable({ providedIn: 'root' })
export class RealtimeService {
  private readonly connection = this.buildConnection();
  private readonly connectedSubject = new Subject<void>();
  private wantConnection = false;

  readonly state = signal<RealtimeState>('disconnected');
  readonly connected = this.connectedSubject.asObservable();

  /**
   * Opens the connection and keeps retrying until it succeeds or `disconnect()` is called.
   * עברית: פותח את החיבור וממשיך לנסות עד שמצליח, או עד שנקרא disconnect().
   */
  async connect(): Promise<void> {
    this.wantConnection = true;
    this.state.set('connecting');

    for (let attempt = 0; this.wantConnection; attempt++) {
      try {
        await this.connection.start();
        this.onConnected();
        return;
      } catch {
        this.state.set('reconnecting');
        await wait(retryDelay(attempt));
      }
    }
  }

  async disconnect(): Promise<void> {
    this.wantConnection = false;
    await this.connection.stop();
    this.state.set('disconnected');
  }

  /**
   * A stream of one kind of server message. Unsubscribing removes the handler.
   * עברית: זרם של סוג אחד של הודעות שרת. ביטול ההרשמה מסיר את ה-handler.
   */
  on<K extends keyof RealtimeMessages>(method: K): Observable<RealtimeMessages[K]> {
    return new Observable((subscriber) => {
      const handler = (payload: RealtimeMessages[K]) => subscriber.next(payload);
      this.connection.on(method, handler);
      return () => this.connection.off(method, handler);
    });
  }

  private onConnected(): void {
    this.state.set('connected');
    this.connectedSubject.next();
  }

  private buildConnection(): HubConnection {
    const connection = new HubConnectionBuilder()
      .withUrl(HUB_URL)
      .withAutomaticReconnect({
        nextRetryDelayInMilliseconds: (context) => retryDelay(context.previousRetryCount),
      })
      .configureLogging(LogLevel.Warning)
      .build();

    connection.onreconnecting(() => this.state.set('reconnecting'));
    connection.onreconnected(() => this.onConnected());
    connection.onclose(() => this.state.set('disconnected'));

    return connection;
  }
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
