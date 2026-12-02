import { Dialog, DialogRef } from '@angular/cdk/dialog';
import { ComponentType } from '@angular/cdk/portal';
import { ChangeDetectionStrategy, Component, inject, Injectable, input } from '@angular/core';
import { Observable } from 'rxjs';
import { Icon } from '../icon/icon';

/**
 * Opens a modal dialog with the app's backdrop. The observable emits the dialog's result when it closes.
 * עברית: פותח חלון דו-שיח מודאלי עם הרקע של האפליקציה. ה-observable פולט את תוצאת החלון כשהוא נסגר.
 */
@Injectable({ providedIn: 'root' })
export class DialogService {
  private readonly dialog = inject(Dialog);

  open<Result, Data>(component: ComponentType<unknown>, data: Data): Observable<Result | undefined> {
    return this.dialog.open<Result, Data>(component, {
      data,
      backdropClass: 'bg-veil',
      panelClass: ['w-[460px]', 'max-w-[calc(100vw-2rem)]'],
    }).closed;
  }
}

/**
 * The frame of every dialog: header with a close button, scrolling body, footer for the buttons.
 *
 *   <fs-dialog-frame heading="הקצאת אירוע" subheading="EV-1873">
 *     ...body...
 *     <ng-container dialogActions> ...buttons... </ng-container>
 *   </fs-dialog-frame>
 *
 * עברית: המסגרת של כל חלון דו-שיח: כותרת עם כפתור סגירה, גוף נגלל, ותחתית לכפתורים.
 */
@Component({
  selector: 'fs-dialog-frame',
  imports: [Icon],
  template: `
    <header class="flex shrink-0 items-start justify-between gap-3 border-b border-line px-5 pt-4 pb-3">
      <div>
        @if (subheading(); as text) {
          <div class="caption data-text">{{ text }}</div>
        }
        <h2 class="mt-0.5 text-[17px] font-semibold">{{ heading() }}</h2>
      </div>
      <button
        type="button"
        class="-me-2 grid size-9 place-items-center rounded-md text-ink-3 hover:bg-surface-2"
        aria-label="סגירה"
        (click)="dialogRef.close()"
      >
        <fs-icon name="x" />
      </button>
    </header>

    <div class="grid gap-3 overflow-y-auto px-5 py-4"><ng-content /></div>

    <footer class="flex shrink-0 items-center justify-end gap-2 rounded-b-2xl border-t border-line bg-canvas px-5 py-3">
      <ng-content select="[dialogActions]" />
    </footer>
  `,
  host: { class: 'flex max-h-[90vh] flex-col rounded-2xl border border-line-strong bg-surface text-ink shadow-popover' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DialogFrame {
  protected readonly dialogRef = inject(DialogRef);

  readonly heading = input.required<string>();
  readonly subheading = input<string>();
}
