import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { AssignmentRequest, AssignmentRequestStatus } from '@field-service/shared/api-models';
import { DispatchStore } from '@field-service/dispatcher/data-access-dispatch';
import { errorMessage } from '@field-service/shared/data-access-api';
import { Avatar, Button, EmptyState, TimeAgo, TimePipe, ToastService } from '@field-service/shared/ui-design-system';

const STATUS_LABELS: Record<AssignmentRequestStatus, string> = {
  pending: 'ממתינה',
  approved: 'אושרה',
  rejected: 'נדחתה',
  withdrawn: 'בוטלה',
};

/**
 * Requests by technicians to take an unassigned event. The dispatcher approves or rejects each one.
 * עברית: בקשות (requests) של טכנאים לקחת אירוע פנוי. הסדרן מאשר או דוחה כל אחת.
 */
@Component({
  selector: 'fs-requests-page',
  imports: [RouterLink, Avatar, Button, EmptyState, TimeAgo, TimePipe],
  templateUrl: './requests-page.html',
  host: { class: 'block h-full overflow-y-auto' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RequestsPage {
  private readonly store = inject(DispatchStore);
  private readonly toasts = inject(ToastService);

  protected readonly statusLabels = STATUS_LABELS;

  /**
   * The id of the request whose decision is being saved, to disable its buttons meanwhile.
   * עברית: מזהה הבקשה שההחלטה עליה נשמרת כרגע, כדי להשבית בינתיים את הכפתורים שלה.
   */
  protected readonly savingRequestId = signal<string | null>(null);

  protected readonly pending = computed(() => {
    const events = this.store.activeEvents();
    return this.store.pendingRequests().map((request) => ({
      request,
      event: events.find((e) => e.id === request.eventId) ?? null,
    }));
  });

  protected readonly decided = computed(() => this.store.requests().filter((r) => r.status !== 'pending'));

  protected decide(request: AssignmentRequest, approve: boolean): void {
    this.savingRequestId.set(request.id);
    this.store.decideRequest(request, approve).subscribe({
      next: () => this.savingRequestId.set(null),
      error: (error: unknown) => {
        this.savingRequestId.set(null);
        this.toasts.error(errorMessage(error));
      },
    });
  }
}
