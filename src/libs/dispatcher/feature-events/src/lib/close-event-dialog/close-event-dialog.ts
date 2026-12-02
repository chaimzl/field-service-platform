import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import type { FieldEvent } from '@field-service/shared/api-models';
import { DispatchStore } from '@field-service/dispatcher/data-access-dispatch';
import { errorMessage } from '@field-service/shared/data-access-api';
import { Alert, Button, DialogFrame } from '@field-service/shared/ui-design-system';

export interface CloseEventDialogData {
  event: FieldEvent;
  /**
   * `done` closes an event whose work is finished; `cancelled` cancels it. Both are final.
   * עברית: done סוגר אירוע שהטיפול בו הסתיים; cancelled מבטל אותו. שניהם סופיים.
   */
  to: 'done' | 'cancelled';
}

/**
 * Asks the dispatcher to confirm a final status change. Closes with `true` after the server accepted it.
 * עברית: מבקש מהסדרן לאשר שינוי סטטוס סופי. נסגר עם true אחרי שהשרת קיבל אותו.
 */
@Component({
  selector: 'fs-close-event-dialog',
  imports: [Alert, Button, DialogFrame],
  template: `
    <fs-dialog-frame [heading]="isCancel ? 'ביטול אירוע' : 'סגירת אירוע'" [subheading]="data.event.id">
      <div class="panel p-3.5">
        <div class="text-sm font-semibold">{{ data.event.title }}</div>
        <div class="caption mt-0.5">{{ data.event.location.address }}</div>
      </div>

      @if (isCancel) {
        <fs-alert tone="danger">
          הביטול סופי. אי אפשר להחזיר אירוע מבוטל למצב פעיל. האירוע נשאר בהיסטוריה עם השעה ושם המבטל.
        </fs-alert>
      } @else {
        <p class="text-[13.5px] leading-relaxed text-ink-2">
          האירוע יעבור ל"הושלם". אי אפשר לפתוח מחדש אירוע שהושלם. הטכנאי יקבל עדכון.
        </p>
      }

      @if (error(); as message) {
        <fs-alert tone="danger">{{ message }}</fs-alert>
      }

      <ng-container dialogActions>
        <button fsButton variant="ghost" type="button" (click)="dialogRef.close()">חזרה</button>
        <button fsButton type="button" [variant]="isCancel ? 'danger' : 'primary'" [disabled]="saving()" (click)="confirm()">
          {{ isCancel ? 'ביטול ' + data.event.id : 'עדכון ל"הושלם"' }}
        </button>
      </ng-container>
    </fs-dialog-frame>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CloseEventDialog {
  protected readonly data = inject<CloseEventDialogData>(DIALOG_DATA);
  protected readonly dialogRef = inject<DialogRef<boolean>>(DialogRef);
  private readonly store = inject(DispatchStore);

  protected readonly isCancel = this.data.to === 'cancelled';
  protected readonly error = signal<string | null>(null);
  protected readonly saving = signal(false);

  protected confirm(): void {
    this.saving.set(true);
    this.error.set(null);

    this.store.changeStatus(this.data.event, this.data.to).subscribe({
      next: () => this.dialogRef.close(true),
      error: (error: unknown) => {
        this.saving.set(false);
        this.error.set(errorMessage(error));
      },
    });
  }
}
