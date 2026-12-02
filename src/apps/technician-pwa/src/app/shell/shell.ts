import { ChangeDetectionStrategy, Component, computed, inject, OnInit } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { RealtimeService } from '@field-service/shared/data-access-api';
import { NotificationsStore } from '@field-service/shared/data-access-notifications';
import { NotificationToasts } from '@field-service/shared/feature-notifications';
import { type ConnectionState, Icon, type IconName, ToastOutlet, TopBar } from '@field-service/shared/ui-design-system';
import { AuthStore } from '@field-service/shared/util-auth';
import { Connectivity, TechnicianEventsStore, TechnicianSession } from '@field-service/technician/data-access-offline';
import { SignOutFlow } from '@field-service/technician/feature-profile';

interface NavItem {
  path: string;
  label: string;
  icon: IconName;
  count: number;
}

/**
 * The frame around every technician screen: top bar, navigation (tabs on a wide screen, a bar at the
 * bottom on a phone) and the notice that the app is working without reception.
 *
 * עברית: המסגרת (shell) שסביב כל מסך של הטכנאי: סרגל עליון, ניווט (לשוניות במסך רחב, סרגל
 * בתחתית בטלפון) וההודעה שהאפליקציה עובדת בלי קליטה.
 */
@Component({
  selector: 'fs-shell',
  imports: [RouterLink, RouterLinkActive, RouterOutlet, Icon, NotificationToasts, ToastOutlet, TopBar],
  templateUrl: './shell.html',
  host: { class: 'flex h-full flex-col' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Shell implements OnInit {
  private readonly session = inject(TechnicianSession);
  protected readonly signOut = inject(SignOutFlow);
  private readonly realtime = inject(RealtimeService);
  private readonly store = inject(TechnicianEventsStore);
  private readonly notifications = inject(NotificationsStore);

  protected readonly user = inject(AuthStore).user;
  protected readonly online = inject(Connectivity).online;

  /**
   * Without reception the live connection cannot be up, whatever SignalR still believes.
   * עברית: בלי קליטה החיבור החי לא יכול להיות פעיל, גם אם SignalR עדיין חושב שכן.
   */
  protected readonly connectionState = computed<ConnectionState>(() =>
    this.online() ? this.realtime.state() : 'disconnected',
  );

  protected readonly navItems = computed<NavItem[]>(() => [
    { path: '/events', label: 'האירועים שלי', icon: 'list', count: this.newAssignmentCount() },
    { path: '/unassigned', label: 'פנויים', icon: 'flag', count: 0 },
    { path: '/notifications', label: 'התראות', icon: 'bell', count: this.notifications.unreadCount() },
    { path: '/profile', label: 'פרופיל', icon: 'user', count: 0 },
  ]);

  private readonly newAssignmentCount = computed(() => this.store.events().filter((e) => !e.acknowledged).length);

  ngOnInit(): void {
    void this.session.start();
  }
}
