import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadTypeScript } from './load-typescript.mjs';
const read = p => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const c = await loadTypeScript(new URL('../src/features/health/chart-model.ts', import.meta.url));
const now = new Date('2026-11-12T12:00:00Z');
const row = (id, metric, daysAgo, value, extra = {}) => ({ id, metric_type: metric, value, systolic: null, diastolic: null, unit: 'kg', source: 'manual',
  recorded_at: new Date(now.getTime() - daysAgo * 86400000).toISOString(), ...extra });

test('Only real readings of the chosen type and range are plotted, oldest first; future/broken rows dropped', () => {
  const rows = [row('a', 'weight', 3, 72), row('b', 'weight', 40, 74), row('c', 'weight', 1, 71.5), row('d', 'resting_heart_rate', 1, 60),
    row('e', 'weight', -1, 70), row('f', 'weight', 2, Number.NaN)];
  assert.deepEqual(c.chartPoints('weight', rows, '30d', now).map(p => p.id), ['a', 'c']);
  assert.deepEqual(c.chartPoints('weight', rows, 'all', now).map(p => p.id), ['b', 'a', 'c']);
  const bp = c.chartPoints('blood_pressure', [row('x', 'blood_pressure', 1, null, { systolic: 118, diastolic: 76 })], '7d', now);
  assert.deepEqual(bp[0].values, [118, 76], 'two lines for blood pressure');
});
test('The curve passes through every reading and never overshoots between two of them (no invented values)', () => {
  const pts = [{ x: 0, y: 50 }, { x: 10, y: 10 }, { x: 20, y: 60 }, { x: 30, y: 58 }, { x: 40, y: 90 }, { x: 50, y: 20 }];
  const d = c.monotonePath(pts);
  const segs = [...d.matchAll(/C([-\d.]+) ([-\d.]+) ([-\d.]+) ([-\d.]+) ([-\d.]+) ([-\d.]+)/g)].map(m => m.slice(1).map(Number));
  assert.equal(segs.length, pts.length - 1);
  segs.forEach(([x1, y1, x2, y2, x3, y3], i) => {
    const p0 = pts[i], p3 = pts[i + 1];
    assert.deepEqual([x3, y3], [p3.x, p3.y], 'ends exactly on the next reading');
    const lo = Math.min(p0.y, p3.y) - 1e-9, hi = Math.max(p0.y, p3.y) + 1e-9;
    for (let t = 0; t <= 1; t += 0.05) {
      const y = (1 - t) ** 3 * p0.y + 3 * (1 - t) ** 2 * t * y1 + 3 * (1 - t) * t ** 2 * y2 + t ** 3 * y3;
      assert.ok(y >= lo && y <= hi, `segment ${i} overshoots at t=${t.toFixed(2)}: ${y}`);
    }
  });
  assert.match(d, /^M0 50C/);
  assert.equal(c.monotonePath([{ x: 0, y: 1 }]), '', 'one reading draws no line');
  assert.equal(c.monotonePath([{ x: 0, y: 1 }, { x: 5, y: 3 }]), 'M0 1L5 3', 'two readings: a straight line');
});
test('Axes: ticks contain every value; right-to-left mirrors time; tap finds the nearest reading', () => {
  for (const [a, b] of [[71.2, 74.9], [118, 118], [0.5, 3000]]) { const t = c.niceTicks(a, b); assert.ok(t[0] <= a && t[t.length - 1] >= b, `${a}-${b}`); }
  const pts = c.chartPoints('weight', [row('a', 'weight', 5, 70), row('b', 'weight', 1, 72)], '7d', now);
  const layout = { width: 300, height: 200, padL: 40, padR: 10, top: 10, bottom: 20 };
  const ltr = c.scale(pts, layout).scaled, rtl = c.scale(pts, { ...layout, rtl: true }).scaled;
  assert.ok(ltr[0].x < ltr[1].x); assert.ok(rtl[0].x > rtl[1].x, 'newest on the left in Arabic');
  assert.equal(c.nearestIndex(ltr, ltr[1].x - 3), 1); assert.equal(c.nearestIndex([], 5), -1);
});
test('Chart UI: empty state under two readings, no normal ranges or interpretation, Reduce Motion, bounded query', () => {
  const ui = read('src/components/health/trend-chart.tsx');
  assert.match(ui, /points\.length < 2 \? <View style=\{s\.center\}>/); assert.match(ui, /Not enough readings in this range/);
  assert.doesNotMatch(ui, /normalRange|targetBand|healthy range|<Rect/i, 'no reference bands are drawn');
  assert.match(ui, /MediLoop does not show normal ranges or interpret trends/);
  assert.match(ui, /entering=\{animate \? FadeIn\.duration\(260\) : undefined\}/);
  assert.match(ui, /accessibilityRole="image" accessibilityLabel=\{summary\}/);
  assert.match(ui, /if \(points\.length < 2\) return null;/, 'sparkline hidden without two readings');
  const svc = read('src/features/health/health-service.ts');
  assert.match(svc, /\.eq\('user_id', userId\)\.eq\('metric_type', metric\)/); assert.match(svc, /\.limit\(SERIES_LIMIT \+ 1\)/); assert.match(svc, /\.limit\(300\)/);
  const health = read('src/components/health/health-screen.tsx');
  assert.match(health, /\['Sleep', 'moon'\], \['Activity', 'zap'\]/); assert.match(health, /COMING SOON/);
  assert.match(health, /Connect Apple Health to see this\. Not available yet; no data is shown\./);
  assert.doesNotMatch(health, /sleepHours|steps:|SAMPLE/);
  assert.match(read('src/components/home/home-dashboard.tsx'), /\{!!recent && <Sparkline rows=\{recent\} metric=\{metric\} \/>\}/);
});
test('Chart text uses the app (system) font: no SVG text, axis numbers and dates are normal Text', () => {
  const ui = read('src/components/health/trend-chart.tsx');
  assert.doesNotMatch(ui, /SvgText|<Text[^>]*fontFamily|fontFamily:/, 'no SVG text and no custom font');
  assert.match(ui, /geo\.ticks\.map\(v => <View key=\{v\} pointerEvents="none" style=\{\[s\.tick/); assert.match(ui, /<Text style=\{s\.tickText\}>\{ltr\(String\(v\)\)\}<\/Text>/);
  assert.match(ui, /<View style=\{s\.dates\}>/);
});
