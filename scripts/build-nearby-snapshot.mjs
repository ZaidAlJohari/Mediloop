#!/usr/bin/env node
// Builds the offline UAE healthcare snapshot used by Nearby from an OpenStreetMap PBF extract.
//
//   curl -L -o /tmp/osm/gcc-states.osm.pbf https://download.geofabrik.de/asia/gcc-states-latest.osm.pbf
//   node scripts/build-nearby-snapshot.mjs /tmp/osm/gcc-states.osm.pbf
//
// Output: src/features/nearby/data/uae-health-places.json
// Data © OpenStreetMap contributors, available under the Open Database License (ODbL 1.0).
// The snapshot is a derived database and must stay under ODbL with attribution.
//
// No third-party dependencies: a minimal reader for the OSM PBF format
// (https://wiki.openstreetmap.org/wiki/PBF_Format). Only raw and zlib blobs are supported,
// which is what Geofabrik publishes.
import { closeSync, openSync, readSync, statSync, writeFileSync, mkdirSync } from 'node:fs';
import { inflateSync } from 'node:zlib';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// Same tag set the app's classifier accepts (categoryOf/normalize in src/features/nearby/nearby-data.ts).
const AMENITY = new Set(['hospital', 'clinic', 'doctors', 'pharmacy']);
const HEALTHCARE = new Set(['hospital', 'clinic', 'doctor', 'pharmacy']);
// Only tags read by normalize() are kept; everything else is dropped to keep the file small.
const KEEP = new Set(['amenity', 'healthcare', 'emergency', 'name', 'name:en', 'name:ar', 'addr:full', 'addr:housenumber',
  'addr:street', 'addr:suburb', 'addr:city', 'addr:postcode', 'phone', 'contact:phone', 'website', 'contact:website',
  'opening_hours', 'disused', 'abandoned', 'access']);

// Approximate UAE outline (lon, lat), drawn wide around the land border and offshore islands
// and narrow on the west so Qatar is excluded. Border towns that share a street grid with the
// UAE (e.g. Al Buraimi next to Al Ain, Dibba) can fall inside; that is acceptable and honest:
// they are real, nearby care.
export const UAE_OUTLINE = [[51.45, 24.15], [52.6, 22.85], [55.2, 22.55], [55.9, 23.75], [56.05, 24.1], [56.42, 24.85],
  [56.42, 25.7], [56.2, 26.15], [55.3, 26.15], [53.0, 25.95], [52.1, 25.2]];
export function inOutline([x, y], poly = UAE_OUTLINE) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
export function relevant(tags) {
  return AMENITY.has(tags.amenity) || HEALTHCARE.has(tags.healthcare);
}

// ---- Minimal protobuf reader (numbers stay below 2^53 for OSM ids and coordinates) ----
class Reader {
  constructor(buf, start = 0, end = buf.length) { this.b = buf; this.p = start; this.end = end; }
  more() { return this.p < this.end; }
  varint() {
    let result = 0, shift = 0, byte;
    do {
      byte = this.b[this.p++];
      result += shift < 28 ? (byte & 0x7f) << shift : (byte & 0x7f) * 2 ** shift;
      shift += 7;
    } while (byte & 0x80);
    return result;
  }
  svarint() { const n = this.varint(); return n % 2 === 1 ? -(n + 1) / 2 : n / 2; }
  key() { const k = this.varint(); return [Math.floor(k / 8), k & 7]; }
  bytes() { const len = this.varint(), s = this.p; this.p += len; return [s, this.p]; }
  skip(wire) {
    if (wire === 0) this.varint(); else if (wire === 1) this.p += 8; else if (wire === 2) this.bytes();
    else if (wire === 5) this.p += 4; else throw new Error('Unsupported wire type ' + wire);
  }
  packed(fn) { const [s, e] = this.bytes(); const r = new Reader(this.b, s, e), out = []; while (r.more()) out.push(fn(r)); return out; }
}
const uv = r => r.varint(), sv = r => r.svarint();
function deltas(values) { let acc = 0; return values.map(v => (acc += v)); }

function* blobs(file) {
  const fd = openSync(file, 'r'), size = statSync(file).size, head = Buffer.alloc(4);
  let pos = 0;
  try {
    while (pos < size) {
      readSync(fd, head, 0, 4, pos); pos += 4;
      const hlen = head.readUInt32BE(0), hbuf = Buffer.alloc(hlen);
      readSync(fd, hbuf, 0, hlen, pos); pos += hlen;
      let type = '', datasize = 0;
      const h = new Reader(hbuf);
      while (h.more()) {
        const [f, w] = h.key();
        if (f === 1) { const [s, e] = h.bytes(); type = hbuf.toString('utf8', s, e); }
        else if (f === 3) datasize = h.varint(); else h.skip(w);
      }
      const bbuf = Buffer.alloc(datasize);
      readSync(fd, bbuf, 0, datasize, pos); pos += datasize;
      const b = new Reader(bbuf);
      let data = null;
      while (b.more()) {
        const [f, w] = b.key();
        if (f === 1) { const [s, e] = b.bytes(); data = bbuf.subarray(s, e); }
        else if (f === 3) { const [s, e] = b.bytes(); data = inflateSync(bbuf.subarray(s, e)); }
        else if ([4, 6, 7].includes(f)) throw new Error('Unsupported PBF compression (field ' + f + ')');
        else b.skip(w);
      }
      yield { type, data };
    }
  } finally { closeSync(fd); }
}

function headerTimestamp(data) {
  const r = new Reader(data);
  while (r.more()) { const [f, w] = r.key(); if (f === 32) return r.varint(); r.skip(w); }
  return null;
}

// Decodes one PrimitiveBlock and reports elements to the visitor.
function block(data, visit) {
  const r = new Reader(data);
  let strings = [], gran = 100, latOff = 0, lonOff = 0;
  const groups = [];
  while (r.more()) {
    const [f, w] = r.key();
    if (f === 1) {
      const [s, e] = r.bytes(), t = new Reader(data, s, e);
      while (t.more()) { const [tf, tw] = t.key(); if (tf === 1) { const [a, z] = t.bytes(); strings.push(data.toString('utf8', a, z)); } else t.skip(tw); }
    } else if (f === 2) groups.push(r.bytes());
    else if (f === 17) gran = r.varint(); else if (f === 19) latOff = r.svarint(); else if (f === 20) lonOff = r.svarint();
    else r.skip(w);
  }
  const lat = v => 1e-9 * (latOff + gran * v), lon = v => 1e-9 * (lonOff + gran * v);
  const tagsOf = (keys, vals) => { const o = {}; for (let i = 0; i < keys.length; i++) o[strings[keys[i]]] = strings[vals[i]]; return o; };
  for (const [gs, ge] of groups) {
    const g = new Reader(data, gs, ge);
    while (g.more()) {
      const [f, w] = g.key();
      if (f === 1 && visit.node) { // Plain nodes (rare in Geofabrik extracts)
        const [s, e] = g.bytes(), n = new Reader(data, s, e); let id = 0, la = 0, lo = 0, keys = [], vals = [];
        while (n.more()) { const [nf, nw] = n.key();
          if (nf === 1) id = n.svarint(); else if (nf === 2) keys = n.packed(uv); else if (nf === 3) vals = n.packed(uv);
          else if (nf === 8) la = n.svarint(); else if (nf === 9) lo = n.svarint(); else n.skip(nw); }
        visit.node(id, lat(la), lon(lo), () => tagsOf(keys, vals), keys.length > 0);
      } else if (f === 2 && visit.node) { // DenseNodes
        const [s, e] = g.bytes(), d = new Reader(data, s, e); let ids = [], las = [], los = [], kv = [];
        while (d.more()) { const [df, dw] = d.key();
          if (df === 1) ids = deltas(d.packed(sv)); else if (df === 8) las = deltas(d.packed(sv)); else if (df === 9) los = deltas(d.packed(sv));
          else if (df === 10) kv = d.packed(uv); else d.skip(dw); }
        let k = 0;
        for (let i = 0; i < ids.length; i++) {
          const start = k; while (k < kv.length && kv[k] !== 0) k += 2;
          const end = k; k++;
          visit.node(ids[i], lat(las[i]), lon(los[i]), () => {
            const o = {}; for (let j = start; j < end; j += 2) o[strings[kv[j]]] = strings[kv[j + 1]]; return o;
          }, end > start);
        }
      } else if (f === 3 && visit.way) {
        const [s, e] = g.bytes(), wr = new Reader(data, s, e); let id = 0, keys = [], vals = [], refs = [];
        while (wr.more()) { const [wf, ww] = wr.key();
          if (wf === 1) id = wr.varint(); else if (wf === 2) keys = wr.packed(uv); else if (wf === 3) vals = wr.packed(uv);
          else if (wf === 8) refs = deltas(wr.packed(sv)); else wr.skip(ww); }
        visit.way(id, () => tagsOf(keys, vals), refs);
      } else if (f === 4 && visit.relation) {
        const [s, e] = g.bytes(), rr = new Reader(data, s, e); let id = 0, keys = [], vals = [], mems = [], types = [];
        while (rr.more()) { const [rf, rw] = rr.key();
          if (rf === 1) id = rr.varint(); else if (rf === 2) keys = rr.packed(uv); else if (rf === 3) vals = rr.packed(uv);
          else if (rf === 9) mems = deltas(rr.packed(sv)); else if (rf === 10) types = rr.packed(uv); else rr.skip(rw); }
        visit.relation(id, () => tagsOf(keys, vals), mems.map((m, i) => [types[i], m]));
      } else g.skip(w);
    }
  }
}

export function scan(file, visit) {
  let timestamp = null;
  for (const { type, data } of blobs(file)) {
    if (type === 'OSMHeader') timestamp = headerTimestamp(data);
    else if (type === 'OSMData') block(data, visit);
  }
  return timestamp;
}

const pickWith = keep => tags => Object.fromEntries(Object.entries(tags).filter(([k]) => keep.has(k)));
const round = v => Math.round(v * 1e6) / 1e6;

/** `match(tags, "type/id")`/`keep` let other snapshots (e.g. volunteering places) reuse the same reader. */
export function build(file, match = relevant, keep = KEEP) {
  const pick = pickWith(keep);
  const places = [];                         // [type, id, lat, lon, tags]
  const ways = new Map(), relations = new Map();
  const relationWays = new Set();
  // Pass 1: tagged objects of interest.
  const timestamp = scan(file, {
    node(id, la, lo, tags, has) { if (!has) return; const t = tags(); if (match(t, `node/${id}`) && inOutline([lo, la])) places.push(['node', id, round(la), round(lo), pick(t)]); },
    way(id, tags, refs) { const t = tags(); if (match(t, `way/${id}`)) ways.set(id, { tags: pick(t), refs }); },
    relation(id, tags, members) { const t = tags(); if (!match(t, `relation/${id}`)) return;
      const w = members.filter(([type]) => type === 1).map(([, m]) => m); w.forEach(m => relationWays.add(m)); relations.set(id, { tags: pick(t), ways: w }); },
  });
  // Pass 2: member ways of relations (for relation centers).
  const memberRefs = new Map();
  if (relationWays.size) scan(file, { way(id, _tags, refs) { if (relationWays.has(id)) memberRefs.set(id, refs); } });
  // Pass 3: coordinates of every needed node.
  const needed = new Set();
  for (const w of ways.values()) w.refs.forEach(r => needed.add(r));
  for (const refs of memberRefs.values()) refs.forEach(r => needed.add(r));
  const coords = new Map();
  scan(file, { node(id, la, lo) { if (needed.has(id)) coords.set(id, [la, lo]); } });
  // Overpass "out center" uses the bounding-box center; do the same.
  const center = refs => {
    let minLa = Infinity, maxLa = -Infinity, minLo = Infinity, maxLo = -Infinity, n = 0;
    for (const r of refs) { const c = coords.get(r); if (!c) continue; n++;
      minLa = Math.min(minLa, c[0]); maxLa = Math.max(maxLa, c[0]); minLo = Math.min(minLo, c[1]); maxLo = Math.max(maxLo, c[1]); }
    return n ? [(minLa + maxLa) / 2, (minLo + maxLo) / 2] : null;
  };
  for (const [id, w] of ways) { const c = center(w.refs); if (c && inOutline([c[1], c[0]])) places.push(['way', id, round(c[0]), round(c[1]), w.tags]); }
  for (const [id, r] of relations) {
    const c = center(r.ways.flatMap(m => memberRefs.get(m) ?? []));
    if (c && inOutline([c[1], c[0]])) places.push(['relation', id, round(c[0]), round(c[1]), r.tags]);
  }
  places.sort((a, b) => a[2] - b[2] || a[3] - b[3] || a[1] - b[1]);
  return { dataDate: timestamp ? new Date(timestamp * 1000).toISOString() : null, places };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const input = process.argv[2];
  if (!input) { console.error('Usage: node scripts/build-nearby-snapshot.mjs <path-to.osm.pbf>'); process.exit(1); }
  const started = Date.now();
  const { dataDate, places } = build(input);
  if (!dataDate) { console.error('PBF header has no replication timestamp; refusing to publish an undated snapshot.'); process.exit(1); }
  const out = resolve(dirname(fileURLToPath(import.meta.url)), '../src/features/nearby/data/uae-health-places.json');
  mkdirSync(dirname(out), { recursive: true });
  const body = { format: 1, dataDate, area: 'United Arab Emirates (approximate outline, includes some border towns)', coverage: UAE_OUTLINE,
    attribution: '© OpenStreetMap contributors', license: 'ODbL-1.0', licenseUrl: 'https://www.openstreetmap.org/copyright', places };
  writeFileSync(out, JSON.stringify(body) + '\n');
  const counts = places.reduce((m, p) => { const k = p[4].amenity ?? 'healthcare=' + p[4].healthcare; m[k] = (m[k] ?? 0) + 1; return m; }, {});
  console.log(JSON.stringify({ out, dataDate, places: places.length, bytes: statSync(out).size, counts, seconds: (Date.now() - started) / 1000 }, null, 2));
}
