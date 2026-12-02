import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { EventStatus, FieldEvent, Technician } from '@field-service/shared/api-models';
import { Icon, TimeAgo } from '@field-service/shared/ui-design-system';

/*
 * The three pieces of information shown per technician.
 * They are separate components because the page shows them twice:
 * as table cells on a wide screen and inside a card on a phone.
 *
 * עברית: שלושת פריטי המידע שמוצגים לכל טכנאי.
 * הם קומפוננטות נפרדות כי העמוד מציג אותם פעמיים:
 * כתאים בטבלה במסך רחב, ובתוך כרטיס בטלפון.
 */

/**
 * Connected or not, and when the technician was last seen.
 * עברית: מחובר או לא, ומתי הטכנאי נראה לאחרונה.
 */
@Component({
  selector: 'fs-technician-connection',
  imports: [TimeAgo],
  template: `
    <span class="text-[12.5px] font-medium" [class]="technician().online ? 'text-ok' : 'text-ink-3'">
      {{ technician().online ? 'מחובר' : 'לא מחובר' }}
    </span>
    @if (!technician().online && technician().lastSeenAt; as lastSeen) {
      <div class="caption">נראה <fs-time-ago [date]="lastSeen" /></div>
    }
  `,
  host: { class: 'block' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TechnicianConnection {
  readonly technician = input.required<Technician>();
}

/**
 * Whether the technician can be notified while the app is closed.
 * עברית: האם אפשר להתריע לטכנאי כשהאפליקציה סגורה.
 */
@Component({
  selector: 'fs-technician-push',
  imports: [Icon],
  template: `
    @if (technician().pushRegistered) {
      <span class="flex items-center gap-1.5 text-[12.5px] text-ink-2">
        <fs-icon name="check" class="size-3.5 text-ok" />רשום · {{ technician().pushDeviceName }}
      </span>
    } @else {
      <span class="flex items-center gap-1.5 text-[12.5px] font-medium text-crit">
        <fs-icon name="alert" class="size-3.5" />לא רשום
      </span>
      <div class="caption">לא יקבל התראה כשהאפליקציה סגורה</div>
    }
  `,
  host: { class: 'block' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TechnicianPush {
  readonly technician = input.required<Technician>();
}

const STATUS_DOT_CLASSES: Record<EventStatus, string> = {
  new: 'bg-accent',
  assigned: 'bg-teal',
  inProgress: 'bg-ok',
  waitingForInfo: 'bg-med',
  done: 'bg-off',
  cancelled: 'bg-off',
};

/**
 * The technician's active events as small links to the event screen.
 * עברית: האירועים הפעילים של הטכנאי כקישורים קטנים למסך האירוע.
 */
@Component({
  selector: 'fs-technician-events',
  imports: [RouterLink],
  template: `
    @for (event of events(); track event.id) {
      <a
        class="inline-flex h-6 items-center gap-1.5 rounded border border-line bg-surface px-2 text-[11.5px] hover:border-line-strong"
        [routerLink]="['/events', event.id]"
        [title]="event.title"
      >
        <span class="size-1.5 rounded-full" [class]="dotClasses[event.status]"></span>
        <span class="data-text">{{ event.id }}</span>
      </a>
    } @empty {
      <span class="caption">אין</span>
    }
  `,
  host: { class: 'flex flex-wrap gap-1' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TechnicianEvents {
  readonly events = input.required<FieldEvent[]>();

  protected readonly dotClasses = STATUS_DOT_CLASSES;
}
