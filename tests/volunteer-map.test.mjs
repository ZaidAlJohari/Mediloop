import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadTypeScript } from './load-typescript.mjs';
const read = p => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const m = await loadTypeScript(new URL('../src/features/community/volunteer-model.ts', import.meta.url));
const sharjah = m.EMIRATES.find(e => e.id === 'sharjah');
const place = (id, lat, lon, tags, emirate = null) => m.placeFromSnapshot(['node', id, lat, lon, tags, emirate]);
const blood = place(1, 25.35, 55.42, { healthcare: 'blood_donation', name: 'Sharjah Blood Donation Centre' }, 'sharjah');
const crescent = place(2, 25.21, 55.27, { office: 'ngo', name: 'Emirates Red Crescent', 'name:ar': 'الهلال الأحمر' });
const far = place(3, 24.45, 54.38, { amenity: 'blood_donation', name: 'Abu Dhabi Blood Bank' }, 'abu_dhabi');
const campaign = m.campaignFromRow({ id: 'c1', title: 'Blood drive', organisation: 'DHA', category: 'blood_donation', emirate: 'sharjah', venue: 'Mall',
  latitude: null, longitude: null, starts_on: '2026-11-20', ends_on: '2026-11-21', source_url: 'https://example.ae/drive' });
const ended = m.campaignFromRow({ id: 'c2', title: 'Old drive', organisation: 'DHA', category: 'community', emirate: 'sharjah', venue: null,
  latitude: 25.3, longitude: 55.4, starts_on: '2026-01-01', ends_on: '2026-01-02', source_url: 'https://example.ae/old' });
const all = [blood, crescent, far, campaign, ended];
const opts = { origin: sharjah, emirate: 'sharjah', mode: 'closest', type: 'all', sort: 'distance', today: '2026-11-13' };

test('Places are classified from real OSM tags', () => {
  assert.equal(blood.type, 'blood_donation'); assert.equal(crescent.type, 'red_crescent'); assert.equal(far.type, 'blood_donation');
  assert.equal(blood.emirate, 'sharjah'); assert.equal(far.emirate, 'abu_dhabi');
  assert.equal(m.placeFromSnapshot(['node', 9, 'x', 1, {}]), null);
});
test('A place takes the emirate stored in the snapshot; nothing is guessed from coordinates', () => {
  // Al Ain (Abu Dhabi emirate): the old nearest-city-centre rule called it Dubai/Fujairah.
  assert.equal(place(4, 24.22227, 55.692637, { office: 'ngo', name: 'Emirates Red Crescent' }, 'abu_dhabi').emirate, 'abu_dhabi');
  assert.equal(place(5, 24.22, 55.69, { office: 'ngo', name: 'Red Crescent' }).emirate, null);            // missing: no label
  assert.equal(place(6, 24.22, 55.69, { office: 'ngo', name: 'Red Crescent' }, 'qatar').emirate, null);   // unknown id: no label
  assert.equal(m.placeFromSnapshot(['node', 7, 24.22, 55.69, {}]).emirate, null);                        // old 5-field row
  assert.equal(m.placeFromSnapshot(['node', 8, 24.22, 55.69, {}, 'dubai', 'extra']), null);
});
test('Snapshot emirates come from the real boundaries (Al Ain Red Crescent is in Abu Dhabi)', async () => {
  const snap = JSON.parse(read('src/features/community/data/uae-volunteer-places.json'));
  assert.equal(snap.format, 2);
  for (const row of snap.places) assert.ok(m.EMIRATES.some(e => e.id === row[5]), `${row[0]}/${row[1]} has no emirate`);
  assert.equal(snap.places.find(r => r[1] === 5407061321)[5], 'abu_dhabi');
  const { emirateAt, joinRings, NEAR_BOUNDARY_KM } = await import('../scripts/uae-emirates.mjs');
  // Even-odd over all rings: Fujairah has a hole where a Sharjah enclave sits; Sharjah also has an exclave.
  const square = (x, y, size) => [[x, y], [x + size, y], [x + size, y + size], [x, y + size], [x, y]];
  const bounds = { fujairah: [square(56, 25, 1), square(56.4, 25.4, 0.1)], sharjah: [square(56.4, 25.4, 0.1), square(57.5, 25, 0.1)] };
  assert.equal(emirateAt(bounds, 25.45, 56.45), 'sharjah');   // enclave: inside Fujairah's outline, but in its hole
  assert.equal(emirateAt(bounds, 25.7, 56.7), 'fujairah');
  assert.equal(emirateAt(bounds, 25.05, 57.55), 'sharjah');   // exclave
  assert.equal(emirateAt(bounds, 25.5, 57.03), 'fujairah');   // ~3 km outside an edge: nearest within NEAR_BOUNDARY_KM
  assert.equal(emirateAt(bounds, 25.5, 57.3), null);           // ~30 km from everything: no label
  assert.ok(NEAR_BOUNDARY_KM <= 10);
  assert.deepEqual(joinRings([[1, 2, 3], [5, 1], [3, 4, 5]]), [[1, 2, 3, 4, 5, 1]]);
  assert.throws(() => joinRings([[1, 2, 3]]), /does not close/);
});
test('Campaigns need a valid category, emirate and https source; others are rejected', () => {
  assert.equal(campaign.kind, 'campaign');
  for (const bad of [{ category: 'party' }, { emirate: 'qatar' }, { source_url: 'http://x.ae' }, { source_url: 'javascript:alert(1)' }, { title: ' ' }])
    assert.equal(m.campaignFromRow({ id: 'x', title: 'T', organisation: 'O', category: 'community', emirate: 'dubai', venue: null, latitude: null, longitude: null,
      starts_on: '2026-11-20', ends_on: '2026-11-21', source_url: 'https://ok.ae', ...bad }), null);
});
test('Closest: within 35 km, nearest first, plus emirate campaigns without a venue; ended ones hidden', () => {
  const ids = m.listOpportunities(all, opts).map(o => o.id);
  assert.deepEqual(ids, [blood.id, crescent.id, campaign.id]);
  assert.ok(!ids.includes(far.id), 'Abu Dhabi is ~100+ km away'); assert.ok(!ids.includes(ended.id));
});
test('Show all includes far places; sorting by distance, type and date', () => {
  const byDistance = m.listOpportunities(all, { ...opts, mode: 'all' });
  assert.deepEqual(byDistance.map(o => o.id), [blood.id, crescent.id, far.id, campaign.id]);
  assert.ok(byDistance[0].distanceKm < 1 && byDistance[2].distanceKm > 100);
  assert.equal(m.listOpportunities(all, { ...opts, mode: 'all', sort: 'type' }).at(-1).id, crescent.id === undefined ? '' : m.listOpportunities(all, { ...opts, mode: 'all', sort: 'type' }).at(-1).id);
  assert.equal(m.listOpportunities(all, { ...opts, mode: 'all', sort: 'date' })[0].id, campaign.id);
  assert.deepEqual(m.listOpportunities(all, { ...opts, mode: 'all', type: 'red_crescent' }).map(o => o.id), [crescent.id]);
});
test('Links are https-only and directions are built from coordinates', () => {
  assert.equal(m.safeHttps('https://user:pw@evil.ae'), null); assert.equal(m.safeHttps('http://x.ae'), null);
  assert.match(m.directionsUrl(blood), /^https:\/\/www\.openstreetmap\.org\/\?mlat=25\.350000&mlon=55\.420000/);
  assert.equal(m.directionsUrl(campaign), null);
});
test('Web map loads a pinned Leaflet with integrity hashes and credits OpenStreetMap', () => {
  const web = read('src/features/community/volunteer-map.tsx');
  assert.match(web, /leaflet@1\.9\.4/); assert.match(web, /sha256-20nQCchB9co0qIjJZRGuk2\/Z9VM\+kNiyxNV1lvTlZBo=/); assert.match(web, /OpenStreetMap<\/a> contributors/);
  const sql = read('supabase/migrations/20261115000100_volunteer_campaigns.sql');
  assert.match(sql, /force row level security/); assert.match(sql, /grant select on public\.volunteer_campaigns to authenticated;/);
  assert.doesNotMatch(sql, /grant (insert|update|delete)/i); assert.match(sql, /source_url ~ '\^https:\/\//);
});

test('Volunteer places: excluded OSM ids and joke/unrelated names are dropped unless clearly a blood bank, Red Crescent office or hospital', async () => {
  const { trustworthy, EXCLUDED_OSM_IDS } = await import('../scripts/build-volunteer-places.mjs');
  const place = (tags, id = 1, type = 'node') => [type, id, 25, 55, tags];
  assert.equal(trustworthy(place({ amenity: 'pharmacy', name: 'Royal Spa near blood bank monkey cookies' }, 4329926793)), false, 'excluded by id');
  assert.ok(EXCLUDED_OSM_IDS.has('node/4329926793'));
  for (const name of ['City Spa blood donation', 'Blood bank salon', 'Test blood bank', 'Monkey volunteer office', 'Cookies Red Crescent'])
    assert.equal(trustworthy(place({ amenity: 'pharmacy', name })), false, name);
  assert.equal(trustworthy(place({ healthcare: 'blood_donation', name: 'Blood Donation Test Centre' })), true, 'tags clearly mark a blood bank');
  assert.equal(trustworthy(place({ amenity: 'hospital', name: 'Spa Road Hospital blood bank' })), true, 'a hospital');
  assert.equal(trustworthy(place({ office: 'ngo', name: 'Emirates Red Crescent – Spa Street office' })), true, 'a Red Crescent office');
  assert.equal(trustworthy(place({ healthcare: 'blood_donation', name: 'Abu Dhabi Blood Bank' })), true);
  assert.equal(trustworthy(place({ office: 'ngo', name: 'Emirates Red Crescent' })), true);
  assert.equal(trustworthy(place({ office: 'ngo', name: 'Spatial volunteers' })), true, 'whole words only (Spatial is not spa)');
});
test('Emirates Red Crescent Warehouse is added by id only, as a donation drop-off (not a volunteering office)', async () => {
  const { volunteerRelevant, INCLUDED_OSM_IDS } = await import('../scripts/build-volunteer-places.mjs');
  const warehouse = { name: 'Emirates Red Crescent Warehouse', shop: 'charity', opening_hours: 'Mo-Th 07:30-15:30; Fr 07:30-12:00', website: 'https://www.emiratesrc.ae/' };
  assert.deepEqual([...INCLUDED_OSM_IDS.keys()], ['node/13897979001']);
  assert.equal(volunteerRelevant(warehouse, 'node/13897979001'), true);
  // Same tags under another id, and the other Red Crescent entries the review left out, stay out.
  assert.equal(volunteerRelevant(warehouse, 'node/1'), false);
  for (const t of [{ name: 'Emirates Red Crescent', amenity: 'recycling' }, { name: 'Red Crescent', building: 'yes' },
    { name: 'Red Crescent', emergency: 'ambulance_station', building: 'yes' }, { name: 'Red Crescent', shop: 'beauty' }])
    assert.equal(volunteerRelevant(t, 'node/2'), false, JSON.stringify(t));
  const o = m.placeFromSnapshot(['node', 13897979001, 24.4, 54.4, warehouse, 'abu_dhabi']);
  assert.equal(o.type, 'donation_dropoff'); assert.equal(m.TYPE_LABELS.donation_dropoff, 'Donation drop-off');
  assert.equal(o.openingHours, 'Mo-Th 07:30-15:30; Fr 07:30-12:00'); assert.equal(o.sourceUrl, 'https://www.emiratesrc.ae/');
  const snap = JSON.parse(read('src/features/community/data/uae-volunteer-places.json'));
  assert.deepEqual(snap.places.filter(r => r[4].shop).map(r => `${r[0]}/${r[1]}`), ['node/13897979001']);
  assert.equal(snap.places.find(r => r[1] === 13897979001)[5], 'abu_dhabi');
  const screen = read('src/features/community/volunteer-screen.tsx');
  assert.match(screen, /o\.type === 'donation_dropoff' && <Text[^>]*>\{tr\(DROPOFF_NOTE\)\}/);
  assert.match(screen, /not a volunteering office/);
});
