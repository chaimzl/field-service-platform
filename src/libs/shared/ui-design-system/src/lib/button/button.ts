import { computed, Directive, input } from '@angular/core';

export type ButtonVariant = 'secondary' | 'primary' | 'dark' | 'danger' | 'ghost';
export type ButtonSize = 'sm' | 'md' | 'lg';

const BASE =
  'inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-md border font-medium transition ' +
  'active:translate-y-px disabled:pointer-events-none disabled:opacity-50';

const VARIANTS: Record<ButtonVariant, string> = {
  secondary: 'border-line-strong bg-surface text-ink shadow-panel hover:bg-surface-2',
  primary: 'border-accent bg-accent text-accent-ink hover:brightness-110',
  dark: 'border-ink bg-ink text-surface hover:opacity-90',
  danger: 'border-crit bg-crit text-on-solid hover:brightness-110',
  ghost: 'border-transparent text-ink-2 hover:bg-surface-2',
};

const SIZES: Record<ButtonSize, string> = {
  sm: 'h-7 px-2.5 text-xs',
  md: 'h-9 px-3 text-[13px]',
  lg: 'h-11 rounded-lg px-4 text-[14.5px]',
};

/**
 * Styles a native button or link as one of the app's buttons.
 *
 *   <button fsButton variant="primary" size="lg">שמירה</button>
 *
 * עברית: מעצב כפתור או קישור רגיל כאחד מכפתורי האפליקציה.
 */
@Directive({
  selector: 'button[fsButton], a[fsButton]',
  host: { '[class]': 'classes()' },
})
export class Button {
  readonly variant = input<ButtonVariant>('secondary');
  readonly size = input<ButtonSize>('md');

  protected readonly classes = computed(() => `${BASE} ${VARIANTS[this.variant()]} ${SIZES[this.size()]}`);
}
