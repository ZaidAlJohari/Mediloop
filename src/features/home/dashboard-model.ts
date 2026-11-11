import type { HealthMeasurement } from '@/types/health-measurement';

export function greeting(name: string | null | undefined, now = new Date()) {
  const hour = now.getHours();
  const salutation = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
  const clean = name?.trim();
  return clean ? salutation + ', ' + clean : salutation;
}

export function sourceLabel(source: string) {
  const labels: Record<string, string> = {
    manual: 'Manual', whoop: 'WHOOP', apple_health: 'Apple Health', health_connect: 'Health Connect',
  };
  return Object.hasOwn(labels, source) ? labels[source] : 'Unknown source';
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
      weekday: date.toLocaleDateString(undefined, { weekday: 'short' }),
      label: date.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' }),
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
  if (sameDay(when, now)) return 'today';
  if (sameDay(when, yesterday)) return 'yesterday';
  if (sameDay(when, tomorrow)) return 'tomorrow';
  return 'on ' + when.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
}
const clock = (d: Date) => d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
export function daySummary({ now, appointments, appointmentsPhase, history, metricLabel }: {
  now: Date; appointments: readonly DayAppointment[]; appointmentsPhase: 'loading' | 'ready' | 'error';
  history: readonly HealthMeasurement[] | null; metricLabel: (metric: HealthMeasurement['metric_type']) => string;
}): DayLine[] {
  const lines: DayLine[] = [];
  const upcoming = appointments.filter(a => new Date(a.starts_at) >= now).sort((a, b) => a.starts_at.localeCompare(b.starts_at));
  const today = upcoming.filter(a => sameDay(new Date(a.starts_at), now));
  let appointmentText: string;
  if (appointmentsPhase === 'loading') appointmentText = 'Checking your appointments…';
  else if (appointmentsPhase === 'error') appointmentText = 'Your appointments could not load right now.';
  else if (today.length) {
    const first = today[0], where = first.facility?.trim() ? ', ' + first.facility.trim() : '';
    appointmentText = today.length === 1 ? `Today you see ${first.provider} at ${clock(new Date(first.starts_at))}${where}.`
      : `You have ${today.length} appointments today. First: ${first.provider} at ${clock(new Date(first.starts_at))}${where}.`;
  } else if (upcoming.length) {
    const next = new Date(upcoming[0].starts_at);
    appointmentText = `Nothing booked today. Next: ${upcoming[0].provider}, ${relativeDay(next, now)} at ${clock(next)}.`;
  } else appointmentText = 'No upcoming appointments saved.';
  lines.push({ key: 'appointments', icon: 'calendar', text: appointmentText });
  if (history) {
    const todayCount = history.filter(r => sameDay(new Date(r.recorded_at), now)).length;
    const last = history[0];
    let text: string;
    if (!last) text = 'No readings recorded yet.';
    else if (todayCount) text = `You recorded ${todayCount} ${todayCount === 1 ? 'reading' : 'readings'} today. Latest: ${metricLabel(last.metric_type)}, ${readingValue(last)} ${last.unit}.`;
    else text = `Your last reading was ${metricLabel(last.metric_type)}, ${readingValue(last)} ${last.unit}, ${relativeDay(new Date(last.recorded_at), now)}.`;
    lines.push({ key: 'readings', icon: 'activity', text });
  }
  return lines;
}
export function nextAppointment(appointments: readonly DayAppointment[], now: Date): DayAppointment | null {
  return appointments.filter(a => new Date(a.starts_at) >= now).sort((a, b) => a.starts_at.localeCompare(b.starts_at))[0] ?? null;
}
