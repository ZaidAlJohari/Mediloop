import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { loadTypeScript } from './load-typescript.mjs';
import { inOutline, relevant, UAE_OUTLINE } from '../scripts/build-nearby-snapshot.mjs';
const data = await loadTypeScript(new URL('../src/features/nearby/nearby-data.ts', import.meta.url));
const read = p => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
// Synthetic fixtures around a Dubai coordinate; never app fallback data.
const dubai = { latitude: 25.2048, longitude: 55.2708, accuracy: 20 };
const square = [[55, 25], [56, 25], [56, 26], [55, 26]];
const snap = (places, extra = {}) => ({ format: 1, dataDate: '2026-11-10T20:21:00Z', coverage: square, places, ...extra });
const at = (id, dLat, tags = { amenity: 'hospital' }, type = 'node') => [type, id, dubai.latitude + dLat, dubai.longitude, tags];

test('Snapshot search reuses normalize: categories, distance order, way centers', () => {
  const r = data.searchSnapshot(snap([at(2, 0.02, { amenity: 'pharmacy', name: 'B' }), at(1, 0.001, { healthcare: 'clinic', name: 'A' }), at(3, 0.005, { amenity: 'doctors' }, 'way')]), dubai, 5000, 42);
  assert.deepEqual(r.places.map(p => p.osmId), ['node/1', 'way/3', 'node/2']);
  assert.deepEqual(r.places.map(p => p.category), ['clinic', 'doctors', 'pharmacy']);
  assert.equal(r.fetchedAt, 42); assert.equal(r.dataDate, '2026-11-10T20:21:00Z'); assert.equal(r.limited, false);
});
test('Snapshot search excludes places beyond the radius and unsafe/disused tags', () => {
  const r = data.searchSnapshot(snap([at(1, 0.06), at(2, 0.001, { amenity: 'hospital', disused: 'yes' }), at(3, 0.001, { amenity: 'hospital', healthcare: 'pharmacy' })]), dubai, 5000);
  assert.equal(r.places.length, 0);
});
test('Snapshot emergency evidence is explicit only, never inferred from hospital names', () => {
  const r = data.searchSnapshot(snap([at(1, 0.001, { amenity: 'hospital', name: 'Emergency Hospital' }), at(2, 0.002, { amenity: 'hospital', emergency: 'yes' }), at(3, 0.003, { amenity: 'pharmacy', emergency: 'yes' })]), dubai, 5000);
  assert.deepEqual(r.places.map(p => p.emergencyCapability), ['unknown', 'yes', 'unknown']);
});
test('Snapshot caps dense areas honestly with the same object budget as live search', () => {
  const many = Array.from({ length: data.MAX_OBJECTS + 50 }, (_, i) => at(i + 1, 0.00001 * i, { amenity: 'pharmacy', name: 'P' + i }));
  const r = data.searchSnapshot(snap(many), dubai, 5000);
  assert.equal(r.limited, true); assert.equal(r.places.length, data.MAX_PLACES); assert.equal(r.places[0].osmId, 'node/1');
});
test('Snapshot refuses searches outside its coverage instead of showing an empty area', () => {
  assert.throws(() => data.searchSnapshot(snap([at(1, 0)]), { latitude: 51.5, longitude: -0.12 }, 5000), { code: 'outside_coverage' });
  assert.throws(() => data.searchSnapshot(snap([]), { latitude: 99, longitude: 0 }, 5000), { code: 'invalid_search' });
});
test('Snapshot service loads once, validates the file and maps load failures to safe errors', async () => {
  let loads = 0;
  const svc = data.createSnapshotService(async () => { loads++; return { default: snap([at(1, 0.001)]) }; }, () => 7);
  assert.equal((await svc.search(dubai, 5000)).places.length, 1); await svc.search(dubai, 10000); assert.equal(loads, 1);
  await assert.rejects(data.createSnapshotService(async () => ({ default: { format: 2 } })).search(dubai, 5000), { code: 'malformed' });
  let fail = true;
  const flaky = data.createSnapshotService(async () => { if (fail) throw new Error('boom'); return snap([]); });
  await assert.rejects(flaky.search(dubai, 5000), { code: 'unavailable' }); fail = false;
  assert.equal((await flaky.search(dubai, 5000)).places.length, 0);
});
test('Snapshot service clear fences a search that was still loading', async () => {
  let release; const gate = new Promise(r => { release = r; });
  const svc = data.createSnapshotService(() => gate.then(() => snap([at(1, 0.001)])));
  const pending = svc.search(dubai, 5000); svc.clear(); release();
  await assert.rejects(pending, { code: 'cancelled' });
});
test('Data date label is fixed-format and honest about invalid dates', () => {
  assert.equal(data.formatDataDate('2026-11-10T20:21:00Z'), '10 Nov 2026');
  assert.equal(data.formatDataDate('nope'), 'an unknown date');
});
test('Builder tag filter matches the live query and the UAE outline excludes neighbours', () => {
  assert.equal(relevant({ amenity: 'doctors' }), true); assert.equal(relevant({ healthcare: 'doctor' }), true);
  assert.equal(relevant({ amenity: 'dentist' }), false); assert.equal(relevant({ healthcare: 'laboratory' }), false);
  for (const [lon, lat] of [[55.27, 25.2], [54.37, 24.45], [55.76, 24.22], [56.33, 25.12], [55.94, 25.79], [52.6, 24.3]]) assert.equal(inOutline([lon, lat]), true, `${lon},${lat}`);
  for (const [lon, lat] of [[51.53, 25.29], [50.1, 26.4], [58.4, 23.6], [56.25, 26.2], [51.0, 24.0]]) assert.equal(inOutline([lon, lat]), false, `${lon},${lat}`);
  assert.ok(UAE_OUTLINE.length > 5);
});
test('Nearby uses the on-device snapshot by default with OSM attribution and data date', () => {
  assert.match(read('src/features/nearby/use-nearby.ts'), /createSnapshotService\(\)/);
  const screen = read('src/features/nearby/nearby-screen.tsx');
  assert.match(screen, /© OpenStreetMap contributors, ODbL/); assert.match(screen, /Directory data as of/);
  assert.doesNotMatch(screen, /alternate data service|Overpass/);
});
const file = new URL('../src/features/nearby/data/uae-health-places.json', import.meta.url);
test('Bundled snapshot is dated, ODbL-attributed, inside its coverage and contains no user data', { skip: !existsSync(file) && 'snapshot not built' }, () => {
  const s = JSON.parse(readFileSync(file, 'utf8'));
  assert.equal(s.format, 1); assert.equal(s.license, 'ODbL-1.0'); assert.match(s.attribution, /OpenStreetMap contributors/);
  assert.ok(Number.isFinite(Date.parse(s.dataDate))); assert.ok(s.places.length > 500);
  for (const [type, id, lat, lon, tags] of s.places) {
    assert.ok(['node', 'way', 'relation'].includes(type) && Number.isSafeInteger(id) && id > 0);
    assert.ok(data.inCoverage({ latitude: lat, longitude: lon }, s.coverage)); assert.ok(relevant(tags));
  }
  const dubaiCare = data.searchSnapshot(s, dubai, 5000);
  assert.ok(dubaiCare.places.length > 0, 'expected real OSM care near central Dubai');
});
