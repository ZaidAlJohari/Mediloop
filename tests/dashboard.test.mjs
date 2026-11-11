import assert from 'node:assert/strict';
import test from 'node:test';
import { loadTypeScript } from './load-typescript.mjs';

const { dashboardRows, greeting, sourceLabel, readingValue, snapshotState, recentActivity, nearbyDates } =
  await loadTypeScript(new URL('../src/features/home/dashboard-model.ts', import.meta.url));
const { createSnapshotCache } = await loadTypeScript(new URL('../src/features/health/snapshot-cache.ts', import.meta.url));

test('greeting follows local time and never invents a missing name', () => {
  assert.equal(greeting(null, new Date(2026, 0, 1, 11)), 'Good morning');
  assert.equal(greeting('  ', new Date(2026, 0, 1, 12)), 'Good afternoon');
  assert.equal(greeting(' Test Name ', new Date(2026, 0, 1, 18)), 'Good evening, Test Name');
});
test('source labels distinguish manual and future health providers', () => {
  assert.equal(sourceLabel('manual'), 'Manual');
  assert.equal(sourceLabel('apple_health'), 'Apple Health');
  assert.equal(sourceLabel('health_connect'), 'Health Connect');
  assert.equal(sourceLabel('whoop'), 'WHOOP');
  assert.equal(sourceLabel('unknown'), 'Unknown source');
  assert.equal(sourceLabel('__proto__'), 'Unknown source');
});
test('health formatting preserves scalar precision and both pressure components', () => {
  assert.equal(readingValue({ metric_type: 'weight', value: 1.2345 }), '1.2345');
  assert.equal(readingValue({ metric_type: 'blood_pressure', systolic: 1, diastolic: 2 }), '1 / 2');
});
test('empty snapshot stays empty and recent selection never manufactures items', () => {
  assert.equal(snapshotState([]), 'empty');
  assert.deepEqual(recentActivity([]), []);
  const rows = Array.from({ length: 8 }, (_, id) => ({ id }));
  assert.equal(snapshotState(rows), 'populated');
  assert.deepEqual(recentActivity(rows), rows.slice(0, 3));
  assert.equal(recentActivity(rows, 100).length, 5);
  assert.equal(recentActivity(rows, -1).length, 0);
  assert.equal(rows.length, 8);
});
test('date strip uses seven real local dates across year and leap boundaries', () => {
  const dates = nearbyDates(new Date(2026, 11, 29, 23, 59));
  assert.equal(dates.length, 7);
  assert.equal(dates[0].key, '2026-12-29');
  assert.equal(dates[6].key, '2027-1-4');
  assert.equal(dates.filter(date => date.today).length, 1);
  assert.equal(nearbyDates(new Date(2024, 1, 28))[1].key, '2024-2-29');
});
test('snapshot cache deduplicates pending requests and reuses fresh bounded data', async () => {
  const cache = createSnapshotCache();
  let calls = 0;
  const load = async () => { calls++; return []; };
  await Promise.all([cache.read('a', load), cache.read('a', load)]);
  await cache.read('a', load, true);
  assert.equal(calls, 1);
  await cache.read('a', load, false);
  assert.equal(calls, 2);
});
test('snapshot cache isolates accounts and invalidates after writes', async () => {
  const cache = createSnapshotCache();
  await cache.read('a', async () => 'A');
  assert.equal(await cache.read('b', async () => 'B', true), 'B');
  cache.clear('b');
  assert.equal(await cache.read('b', async () => 'updated', true), 'updated');
});
test('expired and failed cache entries are retried', async () => {
  const cache = createSnapshotCache(-1);
  await cache.read('a', async () => 'old');
  assert.equal(await cache.read('a', async () => 'new', true), 'new');
  await assert.rejects(cache.read('a', async () => { throw Error('offline'); }));
  assert.equal(await cache.read('a', async () => 'recovered', true), 'recovered');
});
test('an invalidated pending response cannot replace newer cached data', async () => {
  const cache = createSnapshotCache();
  let resolve;
  const old = cache.read('a', () => new Promise(done => { resolve = done; }));
  cache.clear('a');
  await cache.read('a', async () => 'current');
  resolve('stale');
  await old;
  assert.equal(await cache.read('a', async () => 'wrong', true), 'current');
});

test('responsive rows preserve every metric exactly once and handle incomplete rows', () => {
  const metrics = ['weight', 'resting_heart_rate', 'blood_pressure', 'blood_oxygen', 'body_temperature', 'blood_glucose'];
  for (const columns of [1, 2, 3]) {
    const rows = dashboardRows(metrics, columns);
    assert.deepEqual(rows.flat(), metrics);
    assert.ok(rows.every(row => row.length === columns));
  }
  assert.deepEqual(dashboardRows(metrics.slice(0, 5), 2).map(row => row.length), [2, 2, 1]);
  assert.deepEqual(dashboardRows([], 2), []);
  assert.deepEqual(dashboardRows(metrics, 0).flat(), metrics);
});
