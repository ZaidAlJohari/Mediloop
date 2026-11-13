#!/usr/bin/env node
// Builds the offline UAE volunteering-places snapshot for the Volunteer map from the same
// OpenStreetMap PBF extract as Nearby (see scripts/build-nearby-snapshot.mjs for the download):
//
//   node scripts/build-volunteer-places.mjs /tmp/osm/gcc-states.osm.pbf
//
// Keeps real, permanent places where people can volunteer or donate: blood donation centres and
// blood banks, Red Crescent offices/centres, volunteering centres, and reviewed donation drop-offs
// (INCLUDED_OSM_IDS). Nothing is invented.
// Suspicious entries (exclusion list by OSM id, joke/unrelated names) are dropped; see trustworthy().
// Each row is [osmType, osmId, lat, lon, tags, emirate]: the emirate comes from the real OSM emirate
// boundaries (scripts/uae-emirates.mjs), not from the nearest city centre (that put Al Ain in Fujairah).
// Output: src/features/community/data/uae-volunteer-places.json
// Data © OpenStreetMap contributors, ODbL 1.0 (a derived database: keep attribution and licence).
import { mkdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build, UAE_OUTLINE } from './build-nearby-snapshot.mjs';
import { emirateAt, emirateBoundaries } from './uae-emirates.mjs';

const BLOOD = /\bblood\s*(bank|donation|donor|transfusion)|بنك\s*الدم|التبرع\s*بالدم|نقل\s*الدم/i;
const CRESCENT = /red\s*crescent|الهلال\s*الأحمر/i;
const VOLUNTEER = /volunteer|تطوع/i;
const names = t => [t.name, t['name:en'], t['name:ar'], t.operator, t.brand].filter(Boolean).join(' ');
// Places added one by one after review, by id ("type/id"), with what they are shown as. Add more only after checking.
export const INCLUDED_OSM_IDS = new Map([
  ['node/13897979001', 'Emirates Red Crescent Warehouse, Abu Dhabi (shop=charity): shown as a donation drop-off, not a volunteering office'],
]);
export function volunteerRelevant(t, key) {
  if (key && INCLUDED_OSM_IDS.has(key)) return true;
  if (t.healthcare === 'blood_donation' || t.amenity === 'blood_donation' || t['healthcare:speciality'] === 'blood_bank') return true;
  const n = names(t);
  if (BLOOD.test(n) && (t.healthcare || t.amenity || t.office || t.building)) return true;
  // Red Crescent offices and centres (not its hospitals, which are healthcare, not volunteering).
  if (CRESCENT.test(n) && (t.office || t.amenity === 'social_facility' || t.amenity === 'community_centre' || t.social_facility)) return true;
  if (VOLUNTEER.test(n) && (t.office || t.amenity === 'community_centre' || t.amenity === 'social_facility')) return true;
  return false;
}
// Vandalised or joke OpenStreetMap entries, dropped by id ("type/id"). Add more here when found.
export const EXCLUDED_OSM_IDS = new Map([
  ['node/4329926793', 'Royal Spa near blood bank monkey cookies (tagged as a pharmacy; not a blood bank)'],
]);
// Names that do not belong on a volunteering map. Kept only if the tags clearly say what it is.
const SUSPICIOUS_NAME = /\b(spa|salon|cookies?|test|monkey|massage|beauty|nails?|barber)\b/i;
function clearlyMarked(t) {
  if (t.healthcare === 'blood_donation' || t.amenity === 'blood_donation' || t['healthcare:speciality'] === 'blood_bank') return true;
  if (t.amenity === 'hospital' || t.healthcare === 'hospital') return true;
  return CRESCENT.test(names(t)) && !!t.office;
}
/** Second pass on built places: drop excluded ids and suspicious names that are not clearly marked. */
export function trustworthy([type, id, , , t]) {
  if (EXCLUDED_OSM_IDS.has(`${type}/${id}`)) return false;
  if (SUSPICIOUS_NAME.test(names(t)) && !clearlyMarked(t)) return false;
  return true;
}
const KEEP = new Set(['amenity', 'shop', 'healthcare', 'healthcare:speciality', 'office', 'social_facility', 'operator', 'brand', 'name', 'name:en', 'name:ar',
  'addr:full', 'addr:street', 'addr:suburb', 'addr:city', 'phone', 'contact:phone', 'website', 'contact:website', 'opening_hours', 'disused', 'abandoned']);

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const input = process.argv[2];
  if (!input) { console.error('Usage: node scripts/build-volunteer-places.mjs <path-to.osm.pbf>'); process.exit(1); }
  const { dataDate, places } = build(input, volunteerRelevant, KEEP);
  if (!dataDate) { console.error('PBF header has no replication timestamp; refusing to publish an undated snapshot.'); process.exit(1); }
  const open = places.filter(p => !p[4].disused && !p[4].abandoned);
  for (const p of open.filter(p => !trustworthy(p))) console.error(`dropped ${p[0]}/${p[1]}: ${p[4].name ?? p[4]['name:en'] ?? '(no name)'}`);
  const bounds = emirateBoundaries(input);
  const live = open.filter(trustworthy).map(p => [...p, emirateAt(bounds, p[2], p[3])]);
  for (const p of live.filter(p => !p[5])) console.error(`no emirate for ${p[0]}/${p[1]} (outside every boundary)`);
  const out = resolve(dirname(fileURLToPath(import.meta.url)), '../src/features/community/data/uae-volunteer-places.json');
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, JSON.stringify({ format: 2, dataDate, coverage: UAE_OUTLINE, attribution: '© OpenStreetMap contributors', license: 'ODbL-1.0',
    licenseUrl: 'https://www.openstreetmap.org/copyright', places: live }) + '\n');
  console.log(JSON.stringify({ out, dataDate, places: live.length, bytes: statSync(out).size }, null, 2));
}
