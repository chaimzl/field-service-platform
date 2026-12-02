import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import type { FieldEvent } from '@field-service/shared/api-models';
import { errorMessage } from '@field-service/shared/data-access-api';
import { Alert, Button, DialogFrame } from '@field-service/shared/ui-design-system';
import { UnassignedEventsStore } from './unassigned-events.store';

/**
 * Lets the technician ask for an unassigned event, with an optional note for the dispatcher.
 * עברית: מאפשר לטכנאי לבקש אירוע פנוי (unassigned), עם הערה אופציונלית לסדרן.
 */
@Component({
  selector: 'fs-request-dialog',
  imports: [Alert, Button, DialogFrame],
  template: `
    <fs-dialog-frame heading="בקשה לקחת את האירוע" [subheading]="event.id">
      <div class="panel p-3">
        <div class="text-sm font-semibold">{{ event.title }}</div>
        <div class="caption mt-0.5">{{ event.location.address }}</div>
      </div>

      <div class="grid gap-1.5">
        <label class="text-[12.5px] font-medium text-ink-2" for="request-note">הערה לסדרן</label>
        <textarea
          id="request-note"
          class="field h-auto py-2 leading-relaxed"
          rows="3"
          maxlength="300"
          placeholder="למשל: אני קרוב, יש לי את החלק ברכב"
          [value]="note()"
          (input)="note.set($any($event.target).value)"
        ></textarea>
      </div>
      <p class="caption">זו בקשה. הסדרן מחליט אם להקצות לך.</p>

      @if (error(); as message) {
        <fs-alert tone="danger">{{ message }}</fs-alert>
      }

      <ng-container dialogActions>
        <button fsButton variant="ghost" type="button" (click)="dialogRef.close()">ביטול</button>
        <button fsButton variant="primary" type="button" [disabled]="saving()" (click)="submit()">שליחת בקשה</button>
      </ng-container>
    </fs-dialog-frame>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RequestDialog {
  protected readonly event = inject<FieldEvent>(DIALOG_DATA);
  protected readonly dialogRef = inject<DialogRef<boolean>>(DialogRef);
  private readonly store = inject(UnassignedEventsStore);

  protected readonly note = signal('');
  protected readonly error = signal<string | null>(null);
  protected readonly saving = signal(false);

  protected submit(): void {
    this.saving.set(true);
    this.error.set(null);

    this.store.request(this.event.id, this.note().trim()).subscribe({
      next: () => this.dialogRef.close(true),
      error: (error: unknown) => {
        this.saving.set(false);
        this.error.set(errorMessage(error));
      },
    });
  }
}
