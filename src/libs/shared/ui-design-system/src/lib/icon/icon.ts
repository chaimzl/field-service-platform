import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/**
 * The icons in assets/icons.svg.
 * עברית: האייקונים שבקובץ assets/icons.svg.
 */
export type IconName =
  | 'alert'
  | 'back'
  | 'bell'
  | 'check'
  | 'chev'
  | 'clock'
  | 'cloud-up'
  | 'down'
  | 'flag'
  | 'history'
  | 'inbox'
  | 'list'
  | 'logo'
  | 'logout'
  | 'more'
  | 'msg'
  | 'pin'
  | 'radio'
  | 'refresh'
  | 'search'
  | 'send'
  | 'signal'
  | 'swap'
  | 'up'
  | 'user'
  | 'users'
  | 'wifi-off'
  | 'x'
  | 'zap';

/**
 * A line icon from the shared sprite. 16px by default; pass a size class to change it,
 * for example `<fs-icon name="bell" class="size-5" />`. The colour follows the text colour.
 *
 * עברית: אייקון קווי מתוך ה-sprite המשותף. 16 פיקסלים כברירת מחדל; מחלקת גודל משנה זאת,
 * והצבע נקבע לפי צבע הטקסט.
 */
@Component({
  selector: 'fs-icon',
  template: `
    <svg
      class="size-full"
      fill="none"
      stroke="currentColor"
      stroke-width="1.75"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
    >
      <use [attr.href]="'assets/icons.svg#' + name()" />
    </svg>
  `,
  host: { class: 'inline-block size-4 shrink-0' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Icon {
  readonly name = input.required<IconName>();
}
