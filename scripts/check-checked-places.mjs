#!/usr/bin/env node
// Cross-checks the hand-checked places against the real OSM emirate boundaries (the app's own rules
// for required fields, https sources and UAE coordinates are in tests/checked-places.test.mjs):
//
//   node scripts/check-checked-places.mjs /tmp/osm/gcc-states.osm.pbf
//
// Exits with an error if any entry's stated emirate is not where its coordinates are.
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { emirateAt, emirateBoundaries } from './uae-emirates.mjs';

export function emirateMismatches(places, bounds) {
  return places.map(p => ({ id: p.id, stated: p.emirate, actual: emirateAt(bounds, p.latitude, p.longitude) })).filter(x => x.stated !== x.actual);
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const input = process.argv[2];
  if (!input) { console.error('Usage: node scripts/check-checked-places.mjs <path-to.osm.pbf>'); process.exit(1); }
  const file = resolve(dirname(fileURLToPath(import.meta.url)), '../src/features/community/data/uae-checked-places.json');
  const { places } = JSON.parse(readFileSync(file, 'utf8'));
  const bad = emirateMismatches(places, emirateBoundaries(input));
  for (const x of bad) console.error(`${x.id}: says ${x.stated}, coordinates are in ${x.actual ?? 'no emirate'}`);
  console.log(`${places.length} checked places, ${bad.length} emirate mismatches`);
  process.exit(bad.length ? 1 : 0);
}
