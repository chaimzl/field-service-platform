import { formatTimeAgo } from './format-time';

describe('formatTimeAgo', () => {
  const now = new Date('2026-12-01T12:00:00Z').getTime();
  const minutesAgo = (minutes: number) => new Date(now - minutes * 60_000).toISOString();

  it('says "now" for less than a minute', () => {
    expect(formatTimeAgo(minutesAgo(0.5), now)).toBe('עכשיו');
  });

  it('counts minutes up to an hour', () => {
    expect(formatTimeAgo(minutesAgo(5), now)).toBe('לפני 5 דק׳');
    expect(formatTimeAgo(minutesAgo(59), now)).toBe('לפני 59 דק׳');
  });

  it('uses the Hebrew singular and dual forms for one and two hours', () => {
    expect(formatTimeAgo(minutesAgo(70), now)).toBe('לפני שעה');
    expect(formatTimeAgo(minutesAgo(130), now)).toBe('לפני שעתיים');
  });

  it('counts hours within a day', () => {
    expect(formatTimeAgo(minutesAgo(5 * 60), now)).toBe('לפני 5 שע׳');
  });
});
