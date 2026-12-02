import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { Icon } from '../icon/icon';

export type ConnectionState = 'connected' | 'connecting' | 'reconnecting' | 'disconnected';

const LABELS: Record<ConnectionState, string> = {
  connected: 'חי',
  connecting: 'מתחבר',
  reconnecting: 'מתחבר מחדש',
  disconnected: 'מנותק',
};

/**
 * The live-connection indicator in the top bar. The user must always know if the screen is up to date.
 * עברית: מחוון החיבור החי שבסרגל העליון. המשתמש חייב לדעת תמיד אם המסך מעודכן.
 */
@Component({
  selector: 'fs-connection-badge',
  imports: [Icon],
  template: `
    @switch (state()) {
      @case ('connected') {
        <span class="relative size-2 rounded-full bg-bar-ok">
          <span class="absolute inset-0 animate-ping-slow rounded-full bg-bar-ok"></span>
        </span>
      }
      @case ('disconnected') {
        <fs-icon name="wifi-off" class="size-3.5" />
      }
      @default {
        <fs-icon name="refresh" class="size-3.5 animate-spin" />
      }
    }
    <span class="hidden sm:inline">{{ label() }}</span>
  `,
  host: {
    class: 'inline-flex h-7 items-center gap-2 rounded-md border border-bar-line bg-bar-2 px-2.5 text-xs font-medium',
    '[class]': 'colorClass()',
    role: 'status',
    '[attr.aria-label]': '"מצב חיבור: " + label()',
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ConnectionBadge {
  readonly state = input.required<ConnectionState>();

  protected readonly label = computed(() => LABELS[this.state()]);
  protected readonly colorClass = computed(() => {
    if (this.state() === 'connected') return 'text-bar-ok';
    return this.state() === 'disconnected' ? 'text-bar-crit' : 'text-bar-ink-2';
  });
}
