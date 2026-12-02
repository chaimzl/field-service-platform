import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

const HUE_COUNT = 8;

/**
 * The first letter of the first two words: "יוסי אברהם" -> "יא".
 * עברית: האות הראשונה של שתי המילים הראשונות בשם.
 */
function initialsOf(name: string): string {
  return name
    .split(' ')
    .slice(0, 2)
    .map((word) => word[0])
    .join('');
}

/**
 * A stable number between 1 and HUE_COUNT for an id, so a person always gets the same colour.
 * עברית: מספר קבוע בין 1 ל-HUE_COUNT עבור מזהה, כך שאדם מקבל תמיד אותו צבע.
 */
function hueOf(id: string): number {
  let sum = 0;
  for (const char of id) sum += char.charCodeAt(0);
  return (sum % HUE_COUNT) + 1;
}

/**
 * A round badge with a person's initials. `online` adds a presence dot:
 * green when true, grey when false, none when not given.
 *
 * עברית: תג עגול עם ראשי התיבות של אדם. online מוסיף נקודת נוכחות:
 * ירוקה כש-true, אפורה כש-false, ובלי נקודה כשלא נמסר ערך.
 */
@Component({
  selector: 'fs-avatar',
  template: `
    {{ initials() }}
    @if (online() !== undefined) {
      <span
        class="absolute -end-0.5 -bottom-0.5 size-2.5 rounded-full ring-2 ring-surface"
        [class]="online() ? 'bg-ok' : 'bg-off'"
      ></span>
    }
  `,
  host: {
    class: 'relative inline-grid shrink-0 place-items-center rounded-full font-semibold',
    '[class]': 'sizeClasses()',
    '[style.background]': '"var(--fs-hue-" + hue() + "-bg)"',
    '[style.color]': '"var(--fs-hue-" + hue() + "-fg)"',
    '[attr.title]': 'name()',
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Avatar {
  readonly userId = input.required<string>();
  readonly name = input.required<string>();
  readonly size = input<'sm' | 'md' | 'lg'>('md');
  readonly online = input<boolean>();

  protected readonly initials = computed(() => initialsOf(this.name()));
  protected readonly hue = computed(() => hueOf(this.userId()));
  protected readonly sizeClasses = computed(
    () => ({ sm: 'size-6 text-[10px]', md: 'size-8 text-[11.5px]', lg: 'size-12 text-[15px]' })[this.size()],
  );
}
