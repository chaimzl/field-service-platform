import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { Avatar } from '../avatar/avatar';
import { ConnectionBadge, type ConnectionState } from '../connection-badge/connection-badge';
import { Icon } from '../icon/icon';

/**
 * The dark bar at the top of both apps: logo, the app's navigation (projected content),
 * the connection indicator, the signed-in user and a sign-out button.
 * Content marked with the `topBarActions` attribute is placed next to the connection indicator.
 *
 * עברית: הסרגל הכהה שבראש שתי האפליקציות: לוגו, הניווט של האפליקציה (תוכן מוקרן),
 * מחוון החיבור, המשתמש המחובר וכפתור יציאה.
 * תוכן שמסומן ב-attribute בשם topBarActions מוצב ליד מחוון החיבור.
 */
@Component({
  selector: 'fs-top-bar',
  imports: [Avatar, ConnectionBadge, Icon],
  templateUrl: './top-bar.html',
  host: { class: 'relative z-30 flex h-12 shrink-0 items-center gap-3 border-b border-bar-line bg-bar px-4 text-bar-ink' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TopBar {
  readonly userId = input.required<string>();
  readonly userName = input.required<string>();
  readonly roleLabel = input.required<string>();
  readonly connectionState = input.required<ConnectionState>();

  readonly signOut = output<void>();
}
