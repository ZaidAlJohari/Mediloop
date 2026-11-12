// The one place dates and times are turned into text, so every screen reads the same:
//   formatDateTime → "9 Nov 2026, 7:00 AM"   formatDate → "9 Nov 2026"   formatTime → "7:00 AM"
// Fixed English names (no device-locale surprises, identical in tests), no seconds, device local
// time unless { utc: true }. Date-only strings ("2026-11-09") are calendar dates, not UTC instants.
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'] as const;
type Input = string | number | Date;
type Options = { utc?: boolean };

function toDate(value: Input): Date | null {
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const [y, m, d] = value.split('-').map(Number);
    const date = new Date(y, m - 1, d, 12);
    return date.getMonth() === m - 1 ? date : null;
  }
  const date = value instanceof Date ? value : new Date(value);
  return Number.isFinite(date.getTime()) ? date : null;
}
function parts(date: Date, utc = false) {
  return utc
    ? { y: date.getUTCFullYear(), mo: date.getUTCMonth(), d: date.getUTCDate(), wd: date.getUTCDay(), h: date.getUTCHours(), mi: date.getUTCMinutes() }
    : { y: date.getFullYear(), mo: date.getMonth(), d: date.getDate(), wd: date.getDay(), h: date.getHours(), mi: date.getMinutes() };
}

export const UNKNOWN_DATE = 'Unknown date';

export function formatDate(value: Input, { utc }: Options = {}) {
  const date = toDate(value); if (!date) return UNKNOWN_DATE;
  const p = parts(date, utc);
  return `${p.d} ${MONTHS[p.mo]} ${p.y}`;
}
export function formatTime(value: Input, { utc }: Options = {}) {
  const date = toDate(value); if (!date) return UNKNOWN_DATE;
  const p = parts(date, utc);
  return `${p.h % 12 || 12}:${String(p.mi).padStart(2, '0')} ${p.h < 12 ? 'AM' : 'PM'}`;
}
export function formatDateTime(value: Input, options: Options = {}) {
  const date = toDate(value); if (!date) return UNKNOWN_DATE;
  return `${formatDate(date, options)}, ${formatTime(date, options)}`;
}
/** "Thu" (short) or "Thursday". */
export function formatWeekday(value: Input, short = false) {
  const date = toDate(value); if (!date) return UNKNOWN_DATE;
  const name = WEEKDAYS[date.getDay()];
  return short ? name.slice(0, 3) : name;
}
/** "Thursday, 12 Nov" for headings and labels within the current year's context. */
export function formatDayMonth(value: Input, short = false) {
  const date = toDate(value); if (!date) return UNKNOWN_DATE;
  return `${formatWeekday(date, short)}, ${date.getDate()} ${MONTHS[date.getMonth()]}`;
}
