import { Injectable, signal } from '@angular/core';

/**
 * Whether the device has network reception, as the browser reports it.
 * עברית: האם למכשיר יש קליטה (reception), כפי שהדפדפן מדווח.
 */
@Injectable({ providedIn: 'root' })
export class Connectivity {
  readonly online = signal(navigator.onLine);

  constructor() {
    window.addEventListener('online', () => this.online.set(true));
    window.addEventListener('offline', () => this.online.set(false));
  }
}
