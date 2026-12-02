import { ChangeDetectionStrategy, Component, computed, inject, OnInit } from '@angular/core';
import type { AssignmentRequest, FieldEvent } from '@field-service/shared/api-models';
import { errorMessage } from '@field-service/shared/data-access-api';
import { Alert, Button, DialogService, EmptyState, Icon, ToastService } from '@field-service/shared/ui-design-system';
import { EventCard } from '@field-service/shared/ui-events';
import { Connectivity } from '@field-service/technician/data-access-offline';
import { RequestDialog } from './request-dialog';
import { UnassignedEventsStore } from './unassigned-events.store';

/**
 * Events without a technician. The technician may ask for one; the dispatcher decides.
 * עברית: אירועים בלי טכנאי. הטכנאי רשאי לבקש אחד מהם; הסדרן מחליט.
 */
@Component({
  selector: 'fs-unassigned-events-page',
  imports: [Alert, Button, EmptyState, EventCard, Icon],
  templateUrl: './unassigned-events-page.html',
  host: { class: 'block h-full overflow-y-auto' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class UnassignedEventsPage implements OnInit {
  private readonly store = inject(UnassignedEventsStore);
  private readonly dialogs = inject(DialogService);
  private readonly toasts = inject(ToastService);

  protected readonly online = inject(Connectivity).online;
  protected readonly loaded = this.store.loaded;

  /**
   * Each event with this technician's latest request for it, if there is one.
   * עברית: כל אירוע עם הבקשה האחרונה של הטכנאי הזה עבורו, אם יש כזו.
   */
  protected readonly items = computed(() => {
    const requests = this.store.latestRequestByEvent();
    return this.store.events().map((event) => ({ event, request: requests.get(event.id) ?? null }));
  });

  ngOnInit(): void {
    this.store.load();
  }

  protected openRequestDialog(event: FieldEvent): void {
    this.dialogs.open<boolean, FieldEvent>(RequestDialog, event);
  }

  protected withdraw(request: AssignmentRequest): void {
    this.store.withdraw(request).subscribe({
      error: (error: unknown) => this.toasts.error(errorMessage(error)),
    });
  }
}
