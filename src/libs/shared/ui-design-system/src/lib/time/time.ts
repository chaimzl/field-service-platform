import { ChangeDetectionStrategy, Component, computed, inject, Injectable, input, Pipe, PipeTransform, signal } from '@angular/core';
import { formatTime, formatTimeAgo } from './format-time';

const TICK_MS = 30_000;

/** The current time as a signal that updates every 30 seconds, so "5 minutes ago" texts stay correct. */
@Injectable({ providedIn: 'root' })
export class Clock {
  readonly now = signal(Date.now());

  constructor() {
    setInterval(() => this.now.set(Date.now()), TICK_MS);
  }
}

/** `{{ event.createdAt | fsTime }}` -> "14:02". Pass `true` for seconds. */
@Pipe({ name: 'fsTime' })
export class TimePipe implements PipeTransform {
  transform(isoDate: string, withSeconds = false): string {
    return formatTime(isoDate, withSeconds);
  }
}

/** `<fs-time-ago [date]="request.createdAt" />` -> "לפני 5 דק׳", kept up to date. */
@Component({
  selector: 'fs-time-ago',
  template: '{{ text() }}',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TimeAgo {
  private readonly clock = inject(Clock);

  readonly date = input.required<string>();

  protected readonly text = computed(() => formatTimeAgo(this.date(), this.clock.now()));
}
