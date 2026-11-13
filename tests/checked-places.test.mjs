import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadTypeScript } from './load-typescript.mjs';
const read = p => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const c = await loadTypeScript(new URL('../src/features/community/checked-places.ts', import.meta.url));
const TODAY = '2026-11-13';
// SAMPLE entry used only in these tests (not a real place; not in the shipped list).
const sample = (over = {}) => ({ id: 'sample-blood-centre', type: 'blood_donation_centre', name_en: 'SAMPLE Blood Donation Centre', name_ar: 'مركز تجريبي للتبرع بالدم',
  emirate: 'sharjah', address_en: 'SAMPLE street, Sharjah', address_ar: null, latitude: 25.35, longitude: 55.42, opening_hours: null,
  source_url: 'https://example.ae/sample', checked_on: '2026-11-12', osm_id: null, ...over });

test('The shipped checked list is valid, starts empty, and every entry would pass the rules', () => {
  const data = JSON.parse(read('src/features/community/data/uae-checked-places.json'));
  assert.equal(data.format, 1); assert.ok(Array.isArray(data.places));
  assert.deepEqual(data.places, []);   // filled only from official sources supplied by Zaid
  for (const p of data.places) assert.deepEqual(c.checkedPlaceProblems(p, TODAY), [], p.id);
  assert.equal(new Set(data.places.map(p => p.id)).size, data.places.length, 'ids must be unique');
});
test('A complete entry passes; each required field is enforced', () => {
  assert.deepEqual(c.checkedPlaceProblems(sample(), TODAY), []);
  assert.deepEqual(c.checkedPlaceProblems(sample({ address_ar: 'شارع تجريبي', opening_hours: 'Sun–Thu 8:00–15:00', osm_id: 'way/480915884' }), TODAY), []);
  const fails = (over, why) => assert.ok(c.checkedPlaceProblems(sample(over), TODAY).some(p => p.includes(why)), `${JSON.stringify(over)} → ${why}`);
  { const { source_url: _, ...noSource } = sample(); assert.ok(c.checkedPlaceProblems(noSource, TODAY).includes('missing "source_url"')); }
  fails({ source_url: '' }, 'source_url'); fails({ source_url: 'http://example.ae' }, 'source_url');
  fails({ source_url: 'javascript:alert(1)' }, 'source_url'); fails({ source_url: 'https://user:pw@example.ae' }, 'source_url');
  fails({ latitude: 24.0, longitude: 58.5 }, 'outside the UAE');     // Oman (Muscat side)
  fails({ latitude: 26.2, longitude: 50.6 }, 'outside the UAE');     // Bahrain
  fails({ latitude: 0, longitude: 0 }, 'outside the UAE');
  fails({ latitude: '25.3' }, 'numbers'); fails({ longitude: NaN }, 'numbers');
  fails({ name_en: ' ' }, 'name_en'); fails({ name_ar: 'Sharjah centre' }, 'name_ar'); fails({ address_en: '' }, 'address_en');
  fails({ address_ar: 'English' }, 'address_ar'); fails({ type: 'hospital' }, 'type'); fails({ emirate: 'muscat' }, 'emirate');
  fails({ checked_on: '13/11/2026' }, 'checked_on'); fails({ checked_on: '2026-02-30' }, 'checked_on'); fails({ checked_on: '2026-11-14' }, 'future');
  fails({ opening_hours: '' }, 'opening_hours'); fails({ osm_id: '480915884' }, 'osm_id'); fails({ id: 'Has Spaces' }, 'slug');
  fails({ verified: true }, 'unknown field');
  assert.deepEqual(c.checkedPlaceProblems(null, TODAY), ['not an object']);
});
test('Only valid entries are shown, each with its official source link and check date; duplicates and OSM twins are dropped', () => {
  const list = [sample(), sample({ id: 'no-source', source_url: null }), sample({ id: 'abroad', latitude: 23.6, longitude: 58.4 }), sample(),
    sample({ id: 'sample-dropoff', type: 'donation_dropoff', name_en: 'SAMPLE drop-off', name_ar: 'نقطة تجريبية', osm_id: 'node/13897979001', emirate: 'abu_dhabi', latitude: 24.4, longitude: 54.5 })];
  const valid = c.validCheckedPlaces(list, TODAY);
  assert.deepEqual(valid.map(p => p.id), ['sample-blood-centre', 'sample-dropoff']);
  assert.deepEqual(c.validCheckedPlaces('nope', TODAY), []);
  const osm = [{ id: 'osm:node:13897979001', kind: 'place' }, { id: 'osm:way:1', kind: 'place' }];
  const shown = c.withCheckedPlaces(osm, valid, 'ar');
  assert.deepEqual(shown.map(o => o.id), ['checked:sample-blood-centre', 'checked:sample-dropoff', 'osm:way:1']);
  const first = shown[0];
  assert.equal(first.kind, 'checked'); assert.equal(first.type, 'blood_donation'); assert.equal(first.title, 'مركز تجريبي للتبرع بالدم');
  assert.equal(first.address, 'SAMPLE street, Sharjah');   // no Arabic address: English one
  assert.equal(first.sourceUrl, 'https://example.ae/sample'); assert.equal(first.checkedOn, '2026-11-12');
  assert.equal(shown[1].type, 'donation_dropoff');
  for (const o of shown.filter(o => o.kind === 'checked')) assert.ok(o.sourceUrl);
  assert.equal(c.sourceSite('https://www.dha.gov.ae/en/blood'), 'dha.gov.ae');
});
test('The UAE outline matches the snapshot builder, and the screen shows the source on every checked place', async () => {
  const { UAE_OUTLINE } = await import('../scripts/build-nearby-snapshot.mjs');
  assert.deepEqual(c.UAE_OUTLINE.map(p => [...p]), UAE_OUTLINE);
  for (const [lat, lon] of [[24.45, 54.38], [24.22, 55.69], [25.2, 55.27], [25.35, 56.35], [25.79, 55.94], [23.14, 53.79]]) assert.equal(c.inUAE(lat, lon), true, `${lat},${lon}`);
  const screen = read('src/features/community/volunteer-screen.tsx');
  assert.match(screen, /validCheckedPlaces\(checkedList\.places, todayUAE\(\)\)/);
  assert.match(screen, /o\.kind === 'checked' && !!o\.sourceUrl && <Text[^>]*>\{tr\('Source: \{site\}, checked \{date\}'/);
  const { emirateMismatches } = await import('../scripts/check-checked-places.mjs');
  const bounds = { sharjah: [[[55, 25], [56, 25], [56, 26], [55, 26], [55, 25]]] };
  assert.deepEqual(emirateMismatches([sample()], bounds), []);
  assert.deepEqual(emirateMismatches([sample({ emirate: 'dubai' })], bounds), [{ id: 'sample-blood-centre', stated: 'dubai', actual: 'sharjah' }]);
});
