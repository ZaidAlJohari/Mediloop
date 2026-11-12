// Pure date/time picker logic (unit-tested in tests/date-picker.test.mjs). Values stay in the
// formats the forms already validate: dates "YYYY-MM-DD", times "HH:MM" or "HH:MM:SS".
export type DateParts = { y: number; m: number; d: number }; // m is 0–11
export type TimeParts = { h: number; mi: number };

const pad = (n: number) => String(n).padStart(2, '0');
export function daysIn(y: number, m: number) { return new Date(y, m + 1, 0).getDate(); }
export function parseDateValue(value: string | null | undefined): DateParts | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec((value ?? '').trim());
  if (!match) return null;
  const y = Number(match[1]), m = Number(match[2]) - 1, d = Number(match[3]);
  if (m < 0 || m > 11 || d < 1 || d > daysIn(y, m)) return null;
  return { y, m, d };
}
export function formatDateValue({ y, m, d }: DateParts) { return `${y}-${pad(m + 1)}-${pad(d)}`; }
export function parseTimeValue(value: string | null | undefined): TimeParts | null {
  const match = /^(\d{2}):(\d{2})(?::\d{2})?$/.exec((value ?? '').trim());
  if (!match) return null;
  const h = Number(match[1]), mi = Number(match[2]);
  return h <= 23 && mi <= 59 ? { h, mi } : null;
}
export function formatTimeValue({ h, mi }: TimeParts, seconds = false) { return `${pad(h)}:${pad(mi)}${seconds ? ':00' : ''}`; }
/** Keeps the day valid when the month or year changes (31 Jan → Feb gives 28/29) and the year in range. */
export function clampDate({ y, m, d }: DateParts, minYear: number, maxYear: number): DateParts {
  const year = Math.min(maxYear, Math.max(minYear, y));
  return { y: year, m, d: Math.min(d, daysIn(year, m)) };
}
export function range(from: number, to: number) { return Array.from({ length: to - from + 1 }, (_, i) => from + i); }
/** Index on a wheel for a scroll offset, always inside the list. */
export function wheelIndex(offset: number, itemHeight: number, count: number) {
  return Math.max(0, Math.min(count - 1, Math.round(offset / itemHeight)));
}
