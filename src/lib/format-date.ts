// The one place dates and times are turned into text, so every screen reads the same:
//   formatDateTime → "9 Nov 2026, 7:00 AM"   formatDate → "9 Nov 2026"   formatTime → "7:00 AM"
// Fixed English names (no device-locale surprises, identical in tests), no seconds, device local
// time unless { utc: true }. Date-only strings ("2026-11-09") are calendar dates, not UTC instants.
import { getLanguage, tr } from '@/i18n';
const MONTHS_EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;
const WEEKDAYS_EN = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'] as const;
// Arabic (as used in the UAE): Gregorian month names, Western digits, ص/م for AM/PM.
const MONTHS_AR = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'] as const;
const WEEKDAYS_AR = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'] as const;
const ar = () => getLanguage() === 'ar';
const month = (i: number) => (ar() ? MONTHS_AR : MONTHS_EN)[i];
/** Month name (0–11) in the UI language, as used by the date picker. */
export function monthName(i: number) { return month(i); }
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
const unknown = () => tr(UNKNOWN_DATE);

export function formatDate(value: Input, { utc }: Options = {}) {
  const date = toDate(value); if (!date) return unknown();
  const p = parts(date, utc);
  return `${p.d} ${month(p.mo)} ${p.y}`;
}
export function formatTime(value: Input, { utc }: Options = {}) {
  const date = toDate(value); if (!date) return unknown();
  const p = parts(date, utc);
  return `${p.h % 12 || 12}:${String(p.mi).padStart(2, '0')} ${ar() ? (p.h < 12 ? 'ص' : 'م') : p.h < 12 ? 'AM' : 'PM'}`;
}
export function formatDateTime(value: Input, options: Options = {}) {
  const date = toDate(value); if (!date) return unknown();
  return `${formatDate(date, options)}${ar() ? '، ' : ', '}${formatTime(date, options)}`;
}
/** "Thu" (short) or "Thursday". */
export function formatWeekday(value: Input, short = false) {
  const date = toDate(value); if (!date) return unknown();
  if (ar()) return WEEKDAYS_AR[date.getDay()];
  const name = WEEKDAYS_EN[date.getDay()];
  return short ? name.slice(0, 3) : name;
}
/** "Thursday, 12 Nov" for headings and labels within the current year's context. */
export function formatDayMonth(value: Input, short = false) {
  const date = toDate(value); if (!date) return unknown();
  return `${formatWeekday(date, short)}${ar() ? '، ' : ', '}${date.getDate()} ${month(date.getMonth())}`;
}
