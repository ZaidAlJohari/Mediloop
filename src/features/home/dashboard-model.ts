import type { HealthMeasurement } from '@/types/health-measurement';
import { formatDayMonth, formatTime, formatWeekday } from '@/lib/format-date';
import { tr, trValue } from '@/i18n';

export function greeting(name: string | null | undefined, now = new Date()) {
  const hour = now.getHours();
  const salutation = hour < 12 ? tr('Good morning') : hour < 18 ? tr('Good afternoon') : tr('Good evening');
  const clean = name?.trim();
  return clean ? tr('{greeting}, {name}', { greeting: salutation, name: clean }) : salutation;
}

export function sourceLabel(source: string) {
  const labels: Record<string, string> = {
    manual: 'Manual', whoop: 'WHOOP', apple_health: 'Apple Health', health_connect: 'Health Connect',
  };
  return Object.hasOwn(labels, source) ? trValue(labels[source]) : tr('Unknown source');
}

export function readingValue(row: HealthMeasurement) {
  return row.metric_type === 'blood_pressure' ? row.systolic + ' / ' + row.diastolic : String(row.value);
}

export function snapshotState(rows: readonly HealthMeasurement[]) {
  return rows.length === 0 ? 'empty' : 'populated';
}

export function recentActivity(rows: readonly HealthMeasurement[], limit = 3) {
  // The shared service already provides descending timestamp/UUID order, including microseconds.
  return rows.slice(0, Math.max(0, Math.min(5, Math.floor(limit))));
}

export function nearbyDates(now = new Date()) {
  return Array.from({ length: 7 }, (_, index) => {
    const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() + index, 12);
    return {
      key: [date.getFullYear(), date.getMonth() + 1, date.getDate()].join('-'),
      day: date.getDate(),
      weekday: formatWeekday(date, true),
      label: formatDayMonth(date),
      today: index === 0,
    };
  });
}

// Explicit horizontal rows avoid percentage-height dependencies in native ScrollViews.
export function dashboardRows<T>(items: readonly T[], columns: number): T[][] {
  const size = Math.max(1, Math.min(3, Math.floor(columns) || 1));
  const rows: T[][] = [];
  for (let index = 0; index < items.length; index += size) rows.push(items.slice(index, index + size));
  return rows;
}

// "Your day" brief: plain sentences built only from records the user saved. Missing data is
// said plainly ("No readings recorded yet"); nothing is estimated, interpreted or invented.
export type DayAppointment = { provider: string; facility?: string | null; starts_at: string };
export type DayLine = { key: 'appointments' | 'readings'; icon: 'calendar' | 'activity'; text: string };
const sameDay = (a: Date, b: Date) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
export function relativeDay(when: Date, now: Date) {
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1, 12);
  const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 12);
  if (sameDay(when, now)) return tr('today');
  if (sameDay(when, yesterday)) return tr('yesterday');
  if (sameDay(when, tomorrow)) return tr('tomorrow');
  return tr('on {date}', { date: formatDayMonth(when, true) });
}
const clock = (d: Date) => formatTime(d);
// Counts and times only: the appointments themselves are listed in "Upcoming" and reading values in
// "Latest measures", so the brief never repeats a provider name or a reading value.
export function daySummary({ now, appointments, appointmentsPhase, history }: {
  now: Date; appointments: readonly DayAppointment[]; appointmentsPhase: 'loading' | 'ready' | 'error';
  history: readonly HealthMeasurement[] | null;
}): DayLine[] {
  const lines: DayLine[] = [];
  const upcoming = appointments.filter(a => new Date(a.starts_at) >= now).sort((a, b) => a.starts_at.localeCompare(b.starts_at));
  const today = upcoming.filter(a => sameDay(new Date(a.starts_at), now));
  let appointmentText: string;
  if (appointmentsPhase === 'loading') appointmentText = tr('Checking your appointments…');
  else if (appointmentsPhase === 'error') appointmentText = tr('Your appointments could not load right now.');
  else if (today.length === 1) appointmentText = tr('One appointment today, at {time}.', { time: clock(new Date(today[0].starts_at)) });
  else if (today.length) appointmentText = tr('{count} appointments today. The first is at {time}.', { count: today.length, time: clock(new Date(today[0].starts_at)) });
  else if (upcoming.length) appointmentText = tr('Nothing booked today. Your next appointment is {when}.', { when: relativeDay(new Date(upcoming[0].starts_at), now) });
  else appointmentText = tr('No upcoming appointments saved.');
  lines.push({ key: 'appointments', icon: 'calendar', text: appointmentText });
  if (history) {
    const todayCount = history.filter(r => sameDay(new Date(r.recorded_at), now)).length;
    const last = history[0];
    let text: string;
    if (!last) text = tr('No readings recorded yet.');
    else if (todayCount) text = todayCount === 1 ? tr('You recorded one reading today.') : tr('You recorded {count} readings today.', { count: todayCount });
    else text = tr('No readings today. Your last one was {when}.', { when: relativeDay(new Date(last.recorded_at), now) });
    lines.push({ key: 'readings', icon: 'activity', text });
  }
  return lines;
}
export function nextAppointment(appointments: readonly DayAppointment[], now: Date): DayAppointment | null {
  return appointments.filter(a => new Date(a.starts_at) >= now).sort((a, b) => a.starts_at.localeCompare(b.starts_at))[0] ?? null;
}
