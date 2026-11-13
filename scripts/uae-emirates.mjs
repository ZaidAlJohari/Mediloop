// Emirate boundaries from the same OpenStreetMap PBF (boundary=administrative, admin_level=4,
// ISO3166-2 AE-*), used at build time to label each place with the emirate it is really in.
// Data © OpenStreetMap contributors, ODbL 1.0.
import { scan } from './build-nearby-snapshot.mjs';

const ISO = { 'AE-AZ': 'abu_dhabi', 'AE-DU': 'dubai', 'AE-SH': 'sharjah', 'AE-AJ': 'ajman', 'AE-UQ': 'umm_al_quwain',
  'AE-RK': 'ras_al_khaimah', 'AE-FU': 'fujairah' };
// A place just outside every boundary (a pier, a small island) takes the nearest emirate within this distance.
export const NEAR_BOUNDARY_KM = 10;

/** Reads the seven emirate relations and joins their member ways into closed rings: { emirateId: [[[lon, lat], ...], ...] }. */
export function emirateBoundaries(file) {
  const rels = [];
  scan(file, { relation(id, tags, members) { const t = tags();
    if (t.boundary === 'administrative' && t.admin_level === '4' && ISO[t['ISO3166-2']]) rels.push({ emirate: ISO[t['ISO3166-2']], ways: members.filter(([type]) => type === 1).map(([, m]) => m) }); } });
  const found = new Set(rels.map(r => r.emirate));
  if (found.size !== 7) throw new Error(`Expected 7 emirate boundaries, found ${[...found].join(', ') || 'none'}`);
  const need = new Set(rels.flatMap(r => r.ways)), wayRefs = new Map();
  scan(file, { way(id, _t, refs) { if (need.has(id)) wayRefs.set(id, refs); } });
  const nodes = new Set([...wayRefs.values()].flat()), coords = new Map();
  scan(file, { node(id, la, lo) { if (nodes.has(id)) coords.set(id, [lo, la]); } });
  const out = {};
  for (const r of rels) out[r.emirate] = joinRings(r.ways.map(w => wayRefs.get(w)).filter(Boolean)).map(ring => ring.map(n => coords.get(n)).filter(Boolean));
  return out;
}
/** Joins way node lists into closed rings by matching end nodes. Throws on an unclosed ring (broken boundary data). */
export function joinRings(ways) {
  const segs = ways.map(w => [...w]), rings = [];
  while (segs.length) {
    let ring = segs.shift(), grew = true;
    while (ring[0] !== ring[ring.length - 1] && grew) {
      grew = false;
      for (let i = 0; i < segs.length; i++) { const s = segs[i], end = ring[ring.length - 1];
        if (s[0] === end) ring = ring.concat(s.slice(1)); else if (s[s.length - 1] === end) ring = ring.concat([...s].reverse().slice(1)); else continue;
        segs.splice(i, 1); grew = true; break; }
    }
    if (ring[0] !== ring[ring.length - 1]) throw new Error(`Emirate boundary ring does not close (${ring.length} nodes)`);
    rings.push(ring);
  }
  return rings;
}
const inRing = ([x, y], ring) => { let c = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c; }
  return c; };
// Distance in km from a point to a segment, on a local flat projection (fine at the 10 km scale used here).
function segmentKm([px, py], [ax, ay], [bx, by]) {
  const k = Math.cos(py * Math.PI / 180), X = (x) => x * 111.32 * k, Y = (y) => y * 110.57;
  const [qx, qy, ux, uy, vx, vy] = [X(px), Y(py), X(ax), Y(ay), X(bx), Y(by)];
  const dx = vx - ux, dy = vy - uy, len = dx * dx + dy * dy;
  const t = len ? Math.max(0, Math.min(1, ((qx - ux) * dx + (qy - uy) * dy) / len)) : 0;
  return Math.hypot(qx - (ux + t * dx), qy - (uy + t * dy));
}
/** The emirate containing the point (even-odd over all rings, so enclaves and holes work), else the nearest within NEAR_BOUNDARY_KM, else null. */
export function emirateAt(bounds, latitude, longitude) {
  const p = [longitude, latitude];
  for (const [emirate, rings] of Object.entries(bounds)) { let inside = false; for (const ring of rings) if (inRing(p, ring)) inside = !inside; if (inside) return emirate; }
  let best = null, bestKm = NEAR_BOUNDARY_KM;
  for (const [emirate, rings] of Object.entries(bounds)) for (const ring of rings) for (let i = 1; i < ring.length; i++) { const d = segmentKm(p, ring[i - 1], ring[i]); if (d <= bestKm) { best = emirate; bestKm = d; } }
  return best;
}
