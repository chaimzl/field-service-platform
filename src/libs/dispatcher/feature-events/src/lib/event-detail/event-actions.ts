import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import type { FieldEvent } from '@field-service/shared/api-models';
import { DispatchStore } from '@field-service/dispatcher/data-access-dispatch';
import { errorMessage } from '@field-service/shared/data-access-api';
import { Button, DialogService, Icon, ToastService } from '@field-service/shared/ui-design-system';
import { AuthStore } from '@field-service/shared/util-auth';
import { canAssign, canTransfer, canTransition } from '@field-service/shared/util-events';
import { AssignDialog, type AssignDialogData } from '../assign-dialog/assign-dialog';
import { CloseEventDialog, type CloseEventDialogData } from '../close-event-dialog/close-event-dialog';

/**
 * The dispatcher's actions on an active event: assign or transfer, mark priority, close, cancel.
 * Only actions the state machine allows are offered; "close" stays visible but disabled,
 * so the dispatcher sees that it exists and why it is not available yet.
 *
 * עברית: הפעולות של הסדרן על אירוע פעיל: הקצאה או העברה, סימון עדיפות, סגירה, ביטול.
 * מוצעות רק פעולות שמכונת המצבים מתירה; כפתור הסגירה נשאר גלוי אך כבוי,
 * כדי שהסדרן יראה שהוא קיים ולמה עדיין אינו זמין.
 */
@Component({
  selector: 'fs-event-actions',
  imports: [Button, Icon],
  template: `
    <div class="flex flex-wrap items-center gap-2">
      @if (canAssign()) {
        <button fsButton variant="primary" type="button" (click)="openAssignDialog('assign')">
          <fs-icon name="users" />הקצאה לטכנאי
        </button>
      }
      @if (canTransfer()) {
        <button fsButton type="button" (click)="openAssignDialog('transfer')"><fs-icon name="swap" />העברה</button>
      }

      <button
        fsButton
        type="button"
        [class]="event().priority ? 'border-high text-high' : ''"
        [attr.aria-pressed]="event().priority"
        (click)="togglePriority()"
      >
        <fs-icon name="up" />{{ event().priority ? 'הסרת עדיפות' : 'סימון עדיפות' }}
      </button>

      <button fsButton type="button" [variant]="canClose() ? 'dark' : 'secondary'" [disabled]="!canClose()" (click)="openCloseDialog('done')">
        <fs-icon name="check" />סגירת אירוע
      </button>

      <button fsButton variant="danger" type="button" (click)="openCloseDialog('cancelled')">
        <fs-icon name="x" />ביטול אירוע
      </button>
    </div>

    @if (!canClose()) {
      <p class="caption">סגירה אפשרית רק כשהאירוע בטיפול.</p>
    }
  `,
  host: { class: 'grid gap-2' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EventActions {
  private readonly store = inject(DispatchStore);
  private readonly dialogs = inject(DialogService);
  private readonly toasts = inject(ToastService);
  private readonly user = inject(AuthStore).user;

  readonly event = input.required<FieldEvent>();

  protected readonly canAssign = computed(() => this.allows((user) => canAssign(this.event(), user)));
  protected readonly canTransfer = computed(() => this.allows((user) => canTransfer(this.event(), user)));
  protected readonly canClose = computed(() => this.allows((user) => canTransition(this.event(), 'done', user)));

  protected openAssignDialog(mode: AssignDialogData['mode']): void {
    this.dialogs.open<boolean, AssignDialogData>(AssignDialog, { event: this.event(), mode });
  }

  protected openCloseDialog(to: CloseEventDialogData['to']): void {
    this.dialogs.open<boolean, CloseEventDialogData>(CloseEventDialog, { event: this.event(), to });
  }

  protected togglePriority(): void {
    const event = this.event();
    this.store.setPriority(event, !event.priority).subscribe({
      next: (updated) => {
        this.toasts.success(updated.priority ? `${event.id} סומן בעדיפות` : `הוסר סימון העדיפות מ-${event.id}`);
      },
      error: (error: unknown) => this.toasts.error(errorMessage(error)),
    });
  }

  private allows(rule: (user: NonNullable<ReturnType<typeof this.user>>) => boolean): boolean {
    const user = this.user();
    return user !== null && rule(user);
  }
}
