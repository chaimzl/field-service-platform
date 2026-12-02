import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { Button, DialogFrame } from '@field-service/shared/ui-design-system';

/**
 * Shown when the technician signs out while changes are still waiting to be sent.
 * Gets the number of waiting changes. Closes with `true` when the technician signs out anyway.
 * עברית: מוצג כשהטכנאי יוצא מהמערכת בזמן ששינויים עדיין ממתינים לשליחה.
 * מקבל את מספר השינויים הממתינים. נסגר עם true כשהטכנאי יוצא בכל זאת.
 */
@Component({
  selector: 'fs-sign-out-dialog',
  imports: [Button, DialogFrame],
  template: `
    <fs-dialog-frame heading="יש שינויים שלא נשלחו">
      <p class="text-[13.5px] leading-relaxed text-ink-2">
        {{ waiting === 1 ? 'שינוי אחד עדיין לא נשלח' : waiting + ' שינויים עדיין לא נשלחו' }}
        לשרת. יציאה עכשיו תמחק אותם מהטלפון, והסדרנים לא יקבלו אותם.
      </p>
      <p class="text-[13.5px] leading-relaxed text-ink-2">אם נשארים מחוברים, הם יישלחו לבד כשהחיבור לשרת יחזור.</p>

      <ng-container dialogActions>
        <button fsButton variant="ghost" type="button" (click)="dialogRef.close(true)">לצאת ולמחוק</button>
        <button fsButton variant="primary" type="button" (click)="dialogRef.close(false)">להישאר מחובר</button>
      </ng-container>
    </fs-dialog-frame>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SignOutDialog {
  protected readonly waiting = inject<number>(DIALOG_DATA);
  protected readonly dialogRef = inject<DialogRef<boolean>>(DialogRef);
}
