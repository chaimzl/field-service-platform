import { ChangeDetectionStrategy, Component, computed, inject, OnDestroy, OnInit } from '@angular/core';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { DispatchStore } from '@field-service/dispatcher/data-access-dispatch';
import { AuthService, RealtimeService } from '@field-service/shared/data-access-api';
import { NotificationsStore, PushRegistration } from '@field-service/shared/data-access-notifications';
import { NotificationBell, NotificationToasts } from '@field-service/shared/feature-notifications';
import { Alert, Icon, type IconName, PushCard, ToastOutlet, TopBar } from '@field-service/shared/ui-design-system';
import { AuthStore, LOGIN_URL } from '@field-service/shared/util-auth';
import { firstValueFrom } from 'rxjs';

interface NavItem {
  path: string;
  label: string;
  icon: IconName;
  count: number;
  /**
   * A highlighted counter asks for the dispatcher's attention.
   * עברית: מונה מודגש מבקש את תשומת הלב של הסדרן.
   */
  highlightCount: boolean;
}

/**
 * The frame around every dispatcher screen: top bar and navigation, plus the things that live
 * as long as the dispatcher is signed in - the real-time connection and the data it keeps current.
 *
 * עברית: המסגרת (shell) שסביב כל מסך של הסדרן: סרגל עליון וניווט, וגם הדברים שחיים כל עוד הסדרן מחובר למערכת -
 * החיבור בזמן אמת והנתונים שהוא שומר מעודכנים.
 */
@Component({
  selector: 'fs-shell',
  imports: [RouterLink, RouterLinkActive, RouterOutlet, Alert, Icon, NotificationBell, NotificationToasts, PushCard, ToastOutlet, TopBar],
  templateUrl: './shell.html',
  host: { class: 'flex h-full flex-col' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Shell implements OnInit, OnDestroy {
  private readonly auth = inject(AuthStore);
  private readonly authApi = inject(AuthService);
  private readonly router = inject(Router);
  private readonly realtime = inject(RealtimeService);
  private readonly store = inject(DispatchStore);
  private readonly notifications = inject(NotificationsStore);
  protected readonly push = inject(PushRegistration);

  protected readonly user = this.auth.user;
  protected readonly connectionState = this.realtime.state;

  /**
   * While the connection is down the screen may be out of date, and the dispatcher must know it.
   * עברית: כשהחיבור (connection) נפל ייתכן שהמסך אינו מעודכן, והסדרן חייב לדעת זאת.
   */
  protected readonly connectionLost = computed(() => ['reconnecting', 'disconnected'].includes(this.connectionState()));

  protected readonly navItems = computed<NavItem[]>(() => [
    { path: '/events', label: 'אירועים', icon: 'list', count: this.store.activeEvents().length, highlightCount: false },
    { path: '/technicians', label: 'טכנאים', icon: 'users', count: 0, highlightCount: false },
    { path: '/requests', label: 'בקשות', icon: 'flag', count: this.store.pendingRequests().length, highlightCount: true },
  ]);

  ngOnInit(): void {
    this.store.load();
    this.notifications.load();
    void this.realtime.connect();
  }

  ngOnDestroy(): void {
    void this.realtime.disconnect();
  }

  /**
   * Signing out also stops push notifications to this browser, so they never reach the next user.
   * The server ends the session by removing its cookie; the app then forgets the user.
   * עברית: יציאה מהמערכת מפסיקה גם את התראות ה-Push לדפדפן הזה, כדי שלא יגיעו למשתמש הבא.
   * השרת מסיים את הסשן על ידי הסרת ה-cookie שלו; האפליקציה שוכחת אז את המשתמש.
   */
  protected async signOut(): Promise<void> {
    await this.push.disable();
    await firstValueFrom(this.authApi.logout()).catch(() => undefined);
    this.auth.signOut();
    void this.router.navigateByUrl(LOGIN_URL);
  }
}
