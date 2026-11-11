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
