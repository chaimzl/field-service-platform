import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { Alert } from '../alert/alert';
import { Button } from '../button/button';
import { Icon } from '../icon/icon';

/**
 * Shows whether this device gets notifications while the app is closed, and offers to turn them on.
 * The texts are inputs because each app explains the benefit in its own words.
 *
 *   <fs-push-card [status]="push.status()" heading="..." explanation="..." (enable)="push.enable()" />
 *
 * עברית: מציג אם המכשיר הזה מקבל התראות כשהאפליקציה סגורה, ומציע להפעיל אותן.
 * הטקסטים הם inputs, כי כל אפליקציה מסבירה את התועלת במילים שלה.
 */
@Component({
  selector: 'fs-push-card',
  imports: [Alert, Button, Icon],
  template: `
    @switch (status()) {
      @case ('on') {
        <div class="caption flex items-center gap-2 px-4 py-3">
          <fs-icon name="check" class="size-3.5 text-ok" />התראות Push פעילות במכשיר הזה
        </div>
      }
      @case ('off') {
        <fs-alert tone="info" icon="bell" class="m-3">
          <div class="font-semibold">{{ heading() }}</div>
          <div class="mt-1">{{ explanation() }}</div>
          <button fsButton variant="primary" size="sm" type="button" class="mt-2" (click)="enable.emit()">הפעלת התראות</button>
        </fs-alert>
      }
      @case ('blocked') {
        <fs-alert tone="danger" class="m-3">
          <div class="font-semibold">ההתראות חסומות בדפדפן</div>
          <div class="mt-1">לחצו על המנעול ליד הכתובת ← הגדרות אתר ← התראות ← אפשר, ורעננו את הדף.</div>
        </fs-alert>
      }
      @case ('unsupported') {
        <div class="caption px-4 py-3">הדפדפן הזה לא תומך בהתראות כשהאפליקציה סגורה.</div>
      }
    }
  `,
  host: { class: 'block' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PushCard {
  readonly status = input.required<'unsupported' | 'blocked' | 'off' | 'on'>();
  readonly heading = input.required<string>();
  readonly explanation = input.required<string>();

  readonly enable = output<void>();
}
