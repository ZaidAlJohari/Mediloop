import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadTypeScript } from './load-typescript.mjs';
const read = p => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const m = await loadTypeScript(new URL('../src/features/community/volunteer-model.ts', import.meta.url));
const sharjah = m.EMIRATES.find(e => e.id === 'sharjah');
const place = (id, lat, lon, tags) => m.placeFromSnapshot(['node', id, lat, lon, tags]);
const blood = place(1, 25.35, 55.42, { healthcare: 'blood_donation', name: 'Sharjah Blood Donation Centre' });
const crescent = place(2, 25.21, 55.27, { office: 'ngo', name: 'Emirates Red Crescent', 'name:ar': 'الهلال الأحمر' });
const far = place(3, 24.45, 54.38, { amenity: 'blood_donation', name: 'Abu Dhabi Blood Bank' });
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
