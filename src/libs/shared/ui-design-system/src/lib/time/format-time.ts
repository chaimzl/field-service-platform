const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

const timeFormat = new Intl.DateTimeFormat('he-IL', { hour: '2-digit', minute: '2-digit', hour12: false });
const timeWithSecondsFormat = new Intl.DateTimeFormat('he-IL', {
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hour12: false,
});
const dateFormat = new Intl.DateTimeFormat('he-IL', { day: 'numeric', month: 'numeric' });

/**
 * "14:02", or "14:02:37" with seconds.
 * עברית: שעה ודקות, או גם שניות כשמבקשים.
 */
export function formatTime(isoDate: string, withSeconds = false): string {
  return (withSeconds ? timeWithSecondsFormat : timeFormat).format(new Date(isoDate));
}

/**
 * How long ago something happened, in words: "עכשיו", "לפני 5 דק׳", "לפני שעתיים", "1.12".
 * עברית: לפני כמה זמן משהו קרה, במילים.
 */
export function formatTimeAgo(isoDate: string, now: number): string {
  const elapsed = now - new Date(isoDate).getTime();

  if (elapsed < MINUTE) return 'עכשיו';
  if (elapsed < HOUR) return `לפני ${Math.floor(elapsed / MINUTE)} דק׳`;
  if (elapsed < 2 * HOUR) return 'לפני שעה';
  if (elapsed < 3 * HOUR) return 'לפני שעתיים';
  if (elapsed < DAY) return `לפני ${Math.floor(elapsed / HOUR)} שע׳`;
  return dateFormat.format(new Date(isoDate));
}
