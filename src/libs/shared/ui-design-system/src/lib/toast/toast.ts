import { ChangeDetectionStrategy, Component, inject, Injectable, signal } from '@angular/core';
import { Icon } from '../icon/icon';

const VISIBLE_MS = 5000;

interface Toast {
  id: number;
  kind: 'success' | 'error';
  text: string;
}

/**
 * Short confirmations and errors after a user action ("EV-1873 סומן בעדיפות"). They disappear on their own.
 * עברית: אישורים ושגיאות קצרים אחרי פעולה של המשתמש. הם נעלמים מעצמם.
 */
@Injectable({ providedIn: 'root' })
export class ToastService {
  private nextId = 0;

  readonly toasts = signal<Toast[]>([]);

  success(text: string): void {
    this.show('success', text);
  }

  error(text: string): void {
    this.show('error', text);
  }

  dismiss(id: number): void {
    this.toasts.update((toasts) => toasts.filter((t) => t.id !== id));
  }

  private show(kind: Toast['kind'], text: string): void {
    const id = ++this.nextId;
    this.toasts.update((toasts) => [...toasts, { id, kind, text }]);
    setTimeout(() => this.dismiss(id), VISIBLE_MS);
  }
}

/**
 * Renders the toasts. Place once, in the app shell.
 * עברית: מציג את ההודעות הקופצות. מציבים פעם אחת, במסגרת (shell) של האפליקציה.
 */
@Component({
  selector: 'fs-toast-outlet',
  imports: [Icon],
  template: `
    @for (toast of toastService.toasts(); track toast.id) {
      <div
        class="pointer-events-auto flex animate-pop items-center gap-2.5 rounded-xl border px-3.5 py-3 text-[13px] shadow-popover"
        [class]="toast.kind === 'error' ? 'border-crit bg-crit-soft' : 'border-line-strong bg-surface'"
        role="status"
      >
        @if (toast.kind === 'error') {
          <fs-icon name="alert" class="text-crit" />
        } @else {
          <fs-icon name="check" class="text-ok" />
        }
        <span class="flex-1">{{ toast.text }}</span>
        <button type="button" class="text-ink-3" aria-label="סגירה" (click)="toastService.dismiss(toast.id)">
          <fs-icon name="x" />
        </button>
      </div>
    }
  `,
  host: { class: 'pointer-events-none fixed inset-x-4 bottom-20 z-50 grid gap-2 sm:inset-x-auto sm:start-4 sm:bottom-4 sm:w-[340px]' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ToastOutlet {
  protected readonly toastService = inject(ToastService);
}
