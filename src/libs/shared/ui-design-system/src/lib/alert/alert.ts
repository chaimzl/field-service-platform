import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { Icon, type IconName } from '../icon/icon';

export type AlertTone = 'danger' | 'warning' | 'success' | 'info' | 'neutral';

const TONE_CLASSES: Record<AlertTone, { box: string; icon: string }> = {
  danger: { box: 'bg-crit-soft', icon: 'text-crit' },
  warning: { box: 'bg-med-soft', icon: 'text-med' },
  success: { box: 'bg-ok-soft', icon: 'text-ok' },
  info: { box: 'bg-teal-soft', icon: 'text-teal' },
  neutral: { box: 'bg-low-soft', icon: 'text-ink-2' },
};

/**
 * An inline message box with an icon. The content is projected, so it can hold text and buttons.
 *
 *   <fs-alert tone="danger" icon="alert">שם המשתמש או הסיסמה שגויים</fs-alert>
 *
 * עברית: תיבת הודעה בתוך העמוד, עם אייקון. התוכן מוקרן (projected), כך שהיא יכולה להכיל טקסט וכפתורים.
 */
@Component({
  selector: 'fs-alert',
  imports: [Icon],
  template: `
    <fs-icon [name]="icon()" class="mt-0.5" [class]="classes().icon" />
    <div class="min-w-0 flex-1"><ng-content /></div>
  `,
  host: {
    class: 'flex gap-2.5 rounded-md p-3 text-[12.5px] leading-relaxed text-ink',
    '[class]': 'classes().box',
    role: 'status',
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Alert {
  readonly tone = input<AlertTone>('neutral');
  readonly icon = input<IconName>('alert');

  protected readonly classes = computed(() => TONE_CLASSES[this.tone()]);
}
