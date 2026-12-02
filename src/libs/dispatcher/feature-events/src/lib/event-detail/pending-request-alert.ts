import { ChangeDetectionStrategy, Component, inject, input, signal } from '@angular/core';
import type { AssignmentRequest } from '@field-service/shared/api-models';
import { DispatchStore } from '@field-service/dispatcher/data-access-dispatch';
import { errorMessage } from '@field-service/shared/data-access-api';
import { Alert, Button, TimeAgo, ToastService } from '@field-service/shared/ui-design-system';

/**
 * A technician's pending request to take the event, with approve and reject buttons.
 * עברית: בקשה ממתינה של טכנאי לקחת את האירוע, עם כפתורי אישור ודחייה.
 */
@Component({
  selector: 'fs-pending-request-alert',
  imports: [Alert, Button, TimeAgo],
  template: `
    <fs-alert tone="info" icon="flag">
      <div>
        <b class="font-semibold">{{ request().technician.name }}</b> מבקש לקחת את האירוע ·
        <fs-time-ago class="caption" [date]="request().createdAt" />
      </div>
      @if (request().note; as note) {
        <div class="mt-1 text-ink-2">"{{ note }}"</div>
      }
      <div class="mt-2.5 flex gap-2">
        <button fsButton variant="primary" size="sm" type="button" [disabled]="saving()" (click)="decide(true)">אישור והקצאה</button>
        <button fsButton size="sm" type="button" [disabled]="saving()" (click)="decide(false)">דחייה</button>
      </div>
    </fs-alert>
  `,
  host: { class: 'block' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PendingRequestAlert {
  private readonly store = inject(DispatchStore);
  private readonly toasts = inject(ToastService);

  readonly request = input.required<AssignmentRequest>();

  protected readonly saving = signal(false);

  protected decide(approve: boolean): void {
    this.saving.set(true);
    this.store.decideRequest(this.request(), approve).subscribe({
      error: (error: unknown) => {
        this.saving.set(false);
        this.toasts.error(errorMessage(error));
      },
    });
  }
}
