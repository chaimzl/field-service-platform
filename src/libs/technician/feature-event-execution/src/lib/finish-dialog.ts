import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { Button, DialogFrame } from '@field-service/shared/ui-design-system';
import { Connectivity, type LocalEvent } from '@field-service/technician/data-access-offline';

/**
 * Asks the technician to confirm that the work is finished. Closes with `true` on confirmation.
 * עברית: מבקש מהטכנאי לאשר שהטיפול הסתיים. נסגר עם true כשמאשרים.
 */
@Component({
  selector: 'fs-finish-dialog',
  imports: [Button, DialogFrame],
  template: `
    <fs-dialog-frame heading="סיום טיפול" [subheading]="event.id">
      <div class="panel p-3.5">
        <div class="text-sm font-semibold">{{ event.title }}</div>
        <div class="caption mt-0.5">{{ event.location.address }}</div>
      </div>

      <p class="text-[13.5px] leading-relaxed text-ink-2">
        האירוע יעבור ל"הושלם". אי אפשר לפתוח מחדש אירוע שהושלם. הסדרנים יקבלו עדכון.
        @if (!online()) {
          אין קליטה, ולכן העדכון יישמר בטלפון ויישלח כשהקליטה תחזור.
        }
      </p>

      <ng-container dialogActions>
        <button fsButton variant="ghost" type="button" (click)="dialogRef.close(false)">חזרה</button>
        <button fsButton variant="primary" type="button" (click)="dialogRef.close(true)">עדכון ל"הושלם"</button>
      </ng-container>
    </fs-dialog-frame>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FinishDialog {
  protected readonly event = inject<LocalEvent>(DIALOG_DATA);
  protected readonly dialogRef = inject<DialogRef<boolean>>(DialogRef);
  protected readonly online = inject(Connectivity).online;
}
