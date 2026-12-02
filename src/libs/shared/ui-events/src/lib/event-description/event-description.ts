import { afterRenderEffect, ChangeDetectionStrategy, Component, ElementRef, input, signal, viewChild } from '@angular/core';
import type { EventField } from '@field-service/shared/api-models';

/**
 * The description of an event, cut to two lines with a "show more" toggle,
 * and optionally the values that arrived with the event on one line below it.
 *
 * עברית: תיאור האירוע, מקוצר לשתי שורות עם כפתור 'הצג עוד',
 * ואופציונלית הערכים שהגיעו עם האירוע בשורה אחת מתחתיו.
 */
@Component({
  selector: 'fs-event-description',
  templateUrl: './event-description.html',
  host: { class: 'panel block px-4 py-3' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EventDescription {
  readonly description = input.required<string>();
  readonly fields = input<EventField[]>([]);

  protected readonly expanded = signal(false);
  /**
   * True when the text does not fit in two lines, so the toggle is worth showing.
   * עברית: true כשהטקסט לא נכנס בשתי שורות, ולכן כדאי להציג את הכפתור.
   */
  protected readonly overflows = signal(false);

  private readonly text = viewChild<ElementRef<HTMLElement>>('text');

  constructor() {
    afterRenderEffect(() => {
      this.description();
      const text = this.text()?.nativeElement;
      if (text && !this.expanded()) this.overflows.set(text.scrollHeight > text.clientHeight + 1);
    });
  }
}
