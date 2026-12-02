import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { Router } from '@angular/router';
import type { EventStatus } from '@field-service/shared/api-models';
import { Button, DialogService, Icon, ToastService } from '@field-service/shared/ui-design-system';
import { AuthStore } from '@field-service/shared/util-auth';
import { canTransition } from '@field-service/shared/util-events';
import { TechnicianEventsStore, type LocalEvent } from '@field-service/technician/data-access-offline';
import { FinishDialog } from './finish-dialog';

/**
 * The technician's status buttons. Only the moves the state machine allows from the current
 * status are shown, so there is never a button that the server would refuse.
 *
 * עברית: כפתורי הסטטוס של הטכנאי. מוצגים רק המעברים שמכונת המצבים מתירה מהסטטוס הנוכחי,
 * כך שאין אף פעם כפתור שהשרת היה דוחה.
 */
@Component({
  selector: 'fs-execution-actions',
  imports: [Button, Icon],
  template: `
    @if (can('inProgress')) {
      <button fsButton variant="primary" size="lg" type="button" class="max-md:flex-1" (click)="changeStatus('inProgress')">
        {{ event().status === 'waitingForInfo' ? 'חזרה לטיפול' : 'התחלת טיפול' }}
      </button>
    }
    @if (can('done')) {
      <button fsButton variant="primary" size="lg" type="button" class="max-md:flex-1" (click)="confirmFinish()">
        <fs-icon name="check" />סיימתי טיפול
      </button>
    }
    @if (can('waitingForInfo')) {
      <button fsButton size="lg" type="button" (click)="changeStatus('waitingForInfo')">ממתין למידע</button>
    }
  `,
  host: { class: 'flex gap-2' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ExecutionActions {
  private readonly store = inject(TechnicianEventsStore);
  private readonly dialogs = inject(DialogService);
  private readonly toasts = inject(ToastService);
  private readonly router = inject(Router);
  private readonly user = inject(AuthStore).user;

  readonly event = input.required<LocalEvent>();

  protected can(to: EventStatus): boolean {
    const user = this.user();
    return user !== null && canTransition(this.event(), to, user);
  }

  protected changeStatus(to: EventStatus): void {
    void this.store.changeStatus(this.event(), to);
  }

  /**
   * Finishing is final, so it is confirmed first. A finished event leaves the technician's list.
   * עברית: סיום הטיפול הוא סופי, ולכן מאשרים אותו קודם. אירוע שהסתיים יורד מהרשימה של הטכנאי.
   */
  protected confirmFinish(): void {
    const event = this.event();
    this.dialogs.open<boolean, LocalEvent>(FinishDialog, event).subscribe((confirmed) => {
      if (!confirmed) return;
      void this.store.changeStatus(event, 'done');
      this.toasts.success(`${event.id} עודכן ל"הושלם"`);
      void this.router.navigateByUrl('/events');
    });
  }
}
