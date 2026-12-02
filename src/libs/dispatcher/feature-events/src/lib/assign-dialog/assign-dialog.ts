import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import type { FieldEvent } from '@field-service/shared/api-models';
import { DispatchStore } from '@field-service/dispatcher/data-access-dispatch';
import { errorMessage } from '@field-service/shared/data-access-api';
import { Alert, Button, DialogFrame } from '@field-service/shared/ui-design-system';
import { STATUS_LABELS } from '@field-service/shared/util-events';
import { TechnicianPicker } from './technician-picker';

export interface AssignDialogData {
  event: FieldEvent;
  /**
   * `assign` gives a new event to a technician; `transfer` moves an assigned event to another one.
   * עברית: assign נותן אירוע חדש לטכנאי; transfer מעביר אירוע מוקצה לטכנאי אחר.
   */
  mode: 'assign' | 'transfer';
}

/**
 * Choose the technician who gets an event. Closes with `true` after the server accepted the change.
 * עברית: בחירת הטכנאי שיקבל את האירוע. נסגר עם true אחרי שהשרת קיבל את השינוי.
 */
@Component({
  selector: 'fs-assign-dialog',
  imports: [Alert, Button, DialogFrame, TechnicianPicker],
  templateUrl: './assign-dialog.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AssignDialog {
  protected readonly data = inject<AssignDialogData>(DIALOG_DATA);
  protected readonly dialogRef = inject<DialogRef<boolean>>(DialogRef);
  private readonly store = inject(DispatchStore);

  protected readonly isTransfer = this.data.mode === 'transfer';
  protected readonly statusLabel = STATUS_LABELS[this.data.event.status];

  protected readonly selectedId = signal<string | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly saving = signal(false);

  /**
   * A transfer cannot target the technician who already has the event.
   * עברית: אי אפשר להעביר אירוע לטכנאי שכבר מחזיק בו.
   */
  protected readonly candidates = computed(() =>
    this.store.technicians().filter((t) => t.id !== this.data.event.assignee?.id),
  );
  protected readonly activeEventCounts = computed(
    () => new Map([...this.store.activeEventsByTechnician()].map(([id, events]) => [id, events.length])),
  );
  protected readonly selected = computed(() => this.candidates().find((t) => t.id === this.selectedId()) ?? null);

  protected submit(): void {
    const technician = this.selected();
    if (!technician || this.saving()) return;

    this.saving.set(true);
    this.error.set(null);

    const command = this.isTransfer
      ? this.store.transfer(this.data.event, technician.id, '')
      : this.store.assign(this.data.event, technician.id);

    command.subscribe({
      next: () => this.dialogRef.close(true),
      error: (error: unknown) => {
        this.saving.set(false);
        this.error.set(errorMessage(error));
      },
    });
  }
}
