import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import type { EventStatus } from '@field-service/shared/api-models';
import { Icon } from '@field-service/shared/ui-design-system';
import { STATUS_LABELS } from '@field-service/shared/util-events';

/**
 * The normal path of an event. "Waiting for info" is a pause inside the third step.
 * עברית: המסלול הרגיל של אירוע. 'ממתין למידע' הוא השהיה בתוך השלב השלישי.
 */
const STEPS: EventStatus[] = ['new', 'assigned', 'inProgress', 'done'];

interface Step {
  label: string;
  state: 'done' | 'current' | 'upcoming';
}

/**
 * Shows where an event stands on its path from "new" to "done". Not meant for a cancelled event.
 * עברית: מציג היכן האירוע נמצא במסלול שלו מ'חדש' ועד 'הושלם'. לא מיועד לאירוע שבוטל.
 */
@Component({
  selector: 'fs-status-stepper',
  imports: [Icon],
  templateUrl: './status-stepper.html',
  host: { class: 'flex items-center gap-2 sm:gap-3' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class StatusStepper {
  readonly status = input.required<EventStatus>();

  protected readonly isWaiting = computed(() => this.status() === 'waitingForInfo');

  protected readonly steps = computed<Step[]>(() => {
    const currentIndex = this.isWaiting() ? STEPS.indexOf('inProgress') : STEPS.indexOf(this.status());

    return STEPS.map((step, index) => ({
      label: index === currentIndex ? STATUS_LABELS[this.status()] : STATUS_LABELS[step],
      state: index < currentIndex ? 'done' : index === currentIndex ? 'current' : 'upcoming',
    }));
  });
}
