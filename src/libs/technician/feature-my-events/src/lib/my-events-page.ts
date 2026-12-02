import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink, RouterOutlet } from '@angular/router';
import { PushRegistration } from '@field-service/shared/data-access-notifications';
import { Alert, Button, EmptyState, Icon, TimePipe } from '@field-service/shared/ui-design-system';
import { EventCard } from '@field-service/shared/ui-events';
import { describeCommand, TechnicianEventsStore } from '@field-service/technician/data-access-offline';

/**
 * The technician's home screen: the events assigned to them, read from the local copy.
 * Above the list it reports what needs attention - notifications that are off, changes waiting
 * to be sent, and changes the server refused. The open event is a child route.
 *
 * עברית: מסך הבית של הטכנאי: האירועים שהוקצו לו, נקראים מהעותק המקומי.
 * מעל הרשימה מוצג מה שדורש תשומת לב - התראות כבויות, שינויים שממתינים
 * לשליחה, ושינויים שהשרת דחה. האירוע הפתוח הוא נתיב-בן.
 */
@Component({
  selector: 'fs-my-events-page',
  imports: [RouterLink, RouterOutlet, Alert, Button, EmptyState, EventCard, Icon, TimePipe],
  templateUrl: './my-events-page.html',
  host: { class: 'grid h-full grid-rows-[minmax(0,1fr)] md:grid-cols-[360px_minmax(0,1fr)] lg:grid-cols-[400px_minmax(0,1fr)]' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MyEventsPage {
  protected readonly store = inject(TechnicianEventsStore);
  private readonly push = inject(PushRegistration);

  protected readonly eventIsOpen = computed(() => this.store.openEventId() !== null);

  /**
   * Without push the technician would miss an assignment while the app is closed.
   * עברית: בלי Push הטכנאי היה מפספס הקצאה כשהאפליקציה סגורה.
   */
  protected readonly pushIsOff = computed(() => ['off', 'blocked'].includes(this.push.status()));

  protected readonly pendingChanges = computed(() =>
    this.store.outbox().map((entry) => ({ ...entry, description: describeCommand(entry) })),
  );
}
