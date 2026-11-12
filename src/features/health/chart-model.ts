// Health trend charts: pure geometry (unit-tested). Only real, recorded readings are plotted.
// The curve is a monotone cubic (Fritsch–Carlson): it passes exactly through every reading and
// never overshoots between two of them, so it cannot suggest a value that was not recorded.
// No normal ranges, targets or interpretation are drawn.
import type { HealthMeasurement, HealthMetricType } from '@/types/health-measurement';

export const RANGES = ['7d', '30d', '90d', 'all'] as const;
export type ChartRange = typeof RANGES[number];
const DAY = 86400000;
export function rangeStart(range: ChartRange, now: Date): Date | null {
  return range === 'all' ? null : new Date(now.getTime() - ({ '7d': 7, '30d': 30, '90d': 90 } as const)[range] * DAY);
}

export type ChartPoint = { t: number; values: number[]; id: string; recorded_at: string };
/** One series per line: blood pressure has two (systolic, diastolic); every other metric one. */
export function chartPoints(metric: HealthMetricType, rows: readonly HealthMeasurement[], range: ChartRange, now: Date): ChartPoint[] {
  const start = rangeStart(range, now)?.getTime() ?? -Infinity;
  return rows.filter(r => r.metric_type === metric)
    .map(r => ({ id: r.id, recorded_at: r.recorded_at, t: Date.parse(r.recorded_at),
      values: metric === 'blood_pressure' ? [Number(r.systolic), Number(r.diastolic)] : [Number(r.value)] }))
    .filter(p => Number.isFinite(p.t) && p.t >= start && p.t <= now.getTime() && p.values.every(Number.isFinite))
    .sort((a, b) => a.t - b.t || a.id.localeCompare(b.id));
}

/** Rounded axis ticks that contain every value (no padding that would imply a range). */
export function niceTicks(min: number, max: number, count = 4): number[] {
  if (!Number.isFinite(min) || !Number.isFinite(max)) return [];
  if (min === max) { const pad = Math.abs(min) * 0.05 || 1; min -= pad; max += pad; }
  const raw = (max - min) / Math.max(1, count - 1), mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map(m => m * mag).find(s => s >= raw) ?? 10 * mag;
  const lo = Math.floor(min / step) * step, hi = Math.ceil(max / step) * step;
  const ticks: number[] = [];
  for (let v = lo; v <= hi + step / 2; v += step) ticks.push(Number(v.toFixed(6)));
  return ticks;
}

export type Layout = { width: number; height: number; padL: number; padR: number; top: number; bottom: number; rtl?: boolean };
export type Scaled = { x: number; ys: number[] };
/** Pixel positions. In right-to-left layouts time runs from right (oldest) to left (newest). */
export function scale(points: readonly ChartPoint[], layout: Layout) {
  const ticks = niceTicks(Math.min(...points.flatMap(p => p.values)), Math.max(...points.flatMap(p => p.values)));
  const yMin = ticks[0], yMax = ticks[ticks.length - 1];
  const t0 = points[0]?.t ?? 0, t1 = points[points.length - 1]?.t ?? 0;
  const innerW = layout.width - layout.padL - layout.padR, innerH = layout.height - layout.top - layout.bottom;
  const xOf = (t: number) => {
    const f = t1 === t0 ? 0.5 : (t - t0) / (t1 - t0);
    return layout.padL + (layout.rtl ? 1 - f : f) * innerW;
  };
  const yOf = (v: number) => layout.top + (yMax === yMin ? 0.5 : 1 - (v - yMin) / (yMax - yMin)) * innerH;
  return { ticks, yOf, xOf, scaled: points.map(p => ({ x: xOf(p.t), ys: p.values.map(yOf) })) };
}

/** SVG path through the points (monotone cubic). One point: nothing; two: a straight line. */
export function monotonePath(xy: readonly { x: number; y: number }[]): string {
  const n = xy.length;
  if (n < 2) return '';
  const r = (v: number) => Math.round(v * 100) / 100;
  if (n === 2) return `M${r(xy[0].x)} ${r(xy[0].y)}L${r(xy[1].x)} ${r(xy[1].y)}`;
  const dx: number[] = [], m: number[] = [];
  for (let i = 0; i < n - 1; i++) { dx.push(xy[i + 1].x - xy[i].x); m.push(dx[i] === 0 ? 0 : (xy[i + 1].y - xy[i].y) / dx[i]); }
  const tan: number[] = [m[0]];
  for (let i = 1; i < n - 1; i++) tan.push(m[i - 1] * m[i] <= 0 ? 0 : (m[i - 1] + m[i]) / 2);
  tan.push(m[n - 2]);
  for (let i = 0; i < n - 1; i++) {
    if (m[i] === 0) { tan[i] = 0; tan[i + 1] = 0; continue; }
    const a = tan[i] / m[i], b = tan[i + 1] / m[i], s = a * a + b * b;
    if (s > 9) { const k = 3 / Math.sqrt(s); tan[i] = k * a * m[i]; tan[i + 1] = k * b * m[i]; }
  }
  let d = `M${r(xy[0].x)} ${r(xy[0].y)}`;
  for (let i = 0; i < n - 1; i++) {
    const h = dx[i] / 3;
    d += `C${r(xy[i].x + h)} ${r(xy[i].y + tan[i] * h)} ${r(xy[i + 1].x - h)} ${r(xy[i + 1].y - tan[i + 1] * h)} ${r(xy[i + 1].x)} ${r(xy[i + 1].y)}`;
  }
  return d;
}

/** Index of the reading closest to a tap/hover position (horizontal distance only). */
export function nearestIndex(scaled: readonly Scaled[], x: number): number {
  let best = -1, bestD = Infinity;
  scaled.forEach((p, i) => { const d = Math.abs(p.x - x); if (d < bestD) { bestD = d; best = i; } });
  return best;
}
