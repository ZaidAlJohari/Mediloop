// Pure, bounded OSM data boundary. No persistence, analytics, auth, or AI dependencies.
export const CATEGORIES = ['all', 'hospital', 'clinic', 'doctors', 'pharmacy', 'emergency'] as const;
export type Category = typeof CATEGORIES[number];
export type PlaceCategory = Exclude<Category, 'all' | 'emergency'>;
export const CATEGORY_LABELS: Record<Category, string> = { all: 'All', hospital: 'Hospitals', clinic: 'Clinics', doctors: 'Doctors', pharmacy: 'Pharmacies', emergency: 'Emergency care' };
export const RADII = [5000, 10000, 20000] as const;
export type Radius = typeof RADII[number];
export type Point = { latitude: number; longitude: number };
export type Origin = Point & { accuracy: number | null };
export type Place = Point & { osmId: string; osmIds: string[]; name: string | null; category: PlaceCategory;
  address: string | null; distanceMeters: number; phone: string | null; website: string | null; openingHours: string | null;
  emergencyCapability: 'yes' | 'no' | 'unknown'; rawRelevantTypes: string[] };
export type NearbyResult = { places: Place[]; limited: boolean; fetchedAt: number; dataDate?: string };
export type NearbyErrorCode = 'invalid_search' | 'offline' | 'timeout' | 'overloaded' | 'unavailable' | 'malformed' | 'too_large' | 'cancelled' | 'cooldown' | 'outside_coverage';
export class NearbyError extends Error { constructor(public code: NearbyErrorCode) { super(code); } }
export const MAX_OBJECTS = 600;
export const MAX_PLACES = 200;
export const ENDPOINTS = ['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter'] as const;
export function validPoint(value: Point) {
  return !!value && typeof value.latitude === 'number' && typeof value.longitude === 'number'
    && Number.isFinite(value.latitude) && Number.isFinite(value.longitude)
    && Math.abs(value.latitude) <= 90 && Math.abs(value.longitude) <= 180;
}
export function validateSearch(origin: Point, radius: number, category: string = 'all') {
  if (!validPoint(origin) || !RADII.includes(radius as Radius) || !CATEGORIES.includes(category as Category)) throw new NearbyError('invalid_search');
}
export function distance(a: Point, b: Point) {
  if (!validPoint(a) || !validPoint(b)) throw new NearbyError('invalid_search');
  const radians = Math.PI / 180, p = (b.latitude - a.latitude) * radians, l = (b.longitude - a.longitude) * radians;
  const h = Math.sin(p / 2) ** 2 + Math.cos(a.latitude * radians) * Math.cos(b.latitude * radians) * Math.sin(l / 2) ** 2;
  return 6371000 * 2 * Math.asin(Math.sqrt(Math.min(1, Math.max(0, h))));
}
export function buildQuery(origin: Point, radius: number, category: Category = 'all') {
  validateSearch(origin, radius, category);
  const amenity = category === 'all' || category === 'emergency' ? 'hospital|clinic|doctors|pharmacy' : category;
  const healthcare = amenity.replace('doctors', 'doctor');
  const emergency = category === 'emergency' ? '["emergency"="yes"]' : '';
  const around = `(around:${radius},${origin.latitude.toFixed(5)},${origin.longitude.toFixed(5)})`;
  return `[out:json][timeout:15][maxsize:8388608];(nwr${around}["amenity"~"^(${amenity})$"]${emergency};nwr${around}["healthcare"~"^(${healthcare})$"]${emergency};);out body center ${MAX_OBJECTS + 1};`;
}
function row(v: unknown): Record<string, unknown> { return v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : {}; }
export function plain(value: unknown, max = 180): string | null {
  if (typeof value !== 'string') return null;
  // Unicode control/bidi characters cannot obscure external action labels.
  const s = value.replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g, '').replace(/\s+/g, ' ').trim();
  return s ? s.slice(0, max) : null;
}
export function safePhone(value: unknown): string | null {
  if (typeof value !== 'string' || value.length > 40 || !/^\+?[\d ()-]+$/.test(value)) return null;
  const p = value.replace(/[ ()-]/g, '');
  return /^\+?\d{7,15}$/.test(p) ? p : null;
}
export function safeWebsite(value: unknown): string | null {
  if (typeof value !== 'string' || value.length > 1000 || /[\s\\\u0000-\u001f\u007f]/.test(value) || !/^https?:\/\//i.test(value)) return null;
  try {
    const u = new URL(value);
    if (!['https:', 'http:'].includes(u.protocol) || u.username || u.password || !u.hostname.includes('.')
      || u.hostname === 'localhost' || /^(?:127\.|10\.|192\.168\.|169\.254\.|172\.(?:1[6-9]|2\d|3[01])\.)/.test(u.hostname)
      || u.hostname.endsWith('.local') || u.hostname.endsWith('.localhost') || /^\d+(?:\.\d+){3}$/.test(u.hostname) || u.hostname.startsWith('[')) return null;
    return u.toString();
  } catch { return null; }
}
export function directionsUrl(point: Point, platform: 'ios' | 'other') {
  if (!validPoint(point)) throw new NearbyError('invalid_search');
  const destination = `${point.latitude.toFixed(6)},${point.longitude.toFixed(6)}`;
  return platform === 'ios' ? 'https://maps.apple.com/?' + new URLSearchParams({ daddr: destination })
    : 'https://www.google.com/maps/dir/?' + new URLSearchParams({ api: '1', destination });
}
export function osmUrl(osmId: string) {
  if (!/^(node|way|relation)\/[1-9]\d*$/.test(osmId)) throw new NearbyError('invalid_search');
  return 'https://www.openstreetmap.org/' + osmId;
}
export function areaUrl(point: Point) {
  if (!validPoint(point)) throw new NearbyError('invalid_search');
  return `https://www.openstreetmap.org/#map=14/${point.latitude.toFixed(5)}/${point.longitude.toFixed(5)}`;
}
export function formatDistance(meters: number) {
  return meters < 10 ? '<10 m' : meters < 1000 ? `${Math.max(10, Math.round(meters / 10) * 10)} m` : `${(meters / 1000).toFixed(1)} km`;
}
// Fixed English month names so the label is identical on every device and in tests.
export function formatDataDate(iso: string) {
  const d = new Date(iso); if (!Number.isFinite(d.getTime())) return 'an unknown date';
  return `${d.getUTCDate()} ${['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}
export function placeName(place: Place) { return place.name ?? `Unnamed ${place.category === 'doctors' ? "doctor's practice" : place.category}`; }
function categoryOf(tags: Record<string, unknown>): PlaceCategory | null {
  const amenities: Record<string, PlaceCategory> = { hospital: 'hospital', clinic: 'clinic', doctors: 'doctors', pharmacy: 'pharmacy' };
  const types: Record<string, PlaceCategory> = { hospital: 'hospital', clinic: 'clinic', doctor: 'doctors', pharmacy: 'pharmacy' };
  const a = Object.hasOwn(amenities, String(tags.amenity)) ? amenities[String(tags.amenity)] : undefined;
  const h = Object.hasOwn(types, String(tags.healthcare)) ? types[String(tags.healthcare)] : undefined;
  // Conflicting recognized classifications are unsafe to label.
  return a && h && a !== h ? null : a || h || null;
}
export function normalize(value: unknown, origin: Point, radius: number): NearbyResult {
  validateSearch(origin, radius);
  const body = row(value);
  if (!Array.isArray(body.elements) || body.remark || body.elements.length > MAX_OBJECTS + 1) throw new NearbyError('malformed');
  const places: Place[] = []; const seen = new Set<string>();
  for (const entry of body.elements.slice(0, MAX_OBJECTS)) {
    const e = row(entry), tags = row(e.tags), center = e.type === 'node' ? e : row(e.center);
    const category = categoryOf(tags);
    if (!category || !['node','way','relation'].includes(String(e.type)) || !Number.isSafeInteger(e.id) || Number(e.id) <= 0
      || tags.disused === 'yes' || tags.abandoned === 'yes' || tags.access === 'private' || tags.access === 'no') continue;
    const point = { latitude: center.lat, longitude: center.lon } as Point;
    if (!validPoint(point)) continue;
    const meters = distance(origin, point); if (meters > radius) continue;
    const osmId = `${e.type}/${e.id}`; if (seen.has(osmId)) continue; seen.add(osmId);
    const address = plain(tags['addr:full']) ?? plain([plain(tags['addr:housenumber']),plain(tags['addr:street']),plain(tags['addr:suburb']),plain(tags['addr:city']),plain(tags['addr:postcode'])].filter(Boolean).join(', '));
    const p: Place = { ...point, osmId, osmIds: [osmId], name: plain(tags.name) ?? plain(tags['name:en']), category, address,
      distanceMeters: meters, phone: safePhone(tags['contact:phone']) ?? safePhone(tags.phone), website: safeWebsite(tags['contact:website']) ?? safeWebsite(tags.website),
      openingHours: plain(tags.opening_hours, 180), emergencyCapability: tags.emergency === 'yes' && category !== 'pharmacy' ? 'yes' : tags.emergency === 'no' ? 'no' : 'unknown',
      rawRelevantTypes: ['amenity', 'healthcare', 'emergency'].flatMap(k => plain(tags[k], 40) ? [`${k}=${plain(tags[k], 40)}`] : []) };
    // Conservative node/area dedup only: same name/category, near-identical center,
    // matching evidence and contact/address. Never transfer emergency evidence.
    const duplicate = places.find(q => p.name && q.name?.toLocaleLowerCase() === p.name.toLocaleLowerCase()
      && q.category === p.category && q.osmId.split('/')[0] !== p.osmId.split('/')[0]
      && q.emergencyCapability === p.emergencyCapability && q.phone === p.phone && q.website === p.website
      && q.address === p.address && q.openingHours === p.openingHours && distance(q, p) < 30);
    if (duplicate) duplicate.osmIds.push(osmId); else places.push(p);
  }
  places.sort((a, b) => a.distanceMeters - b.distanceMeters || a.osmId.localeCompare(b.osmId));
  return { places: places.slice(0, MAX_PLACES), limited: body.elements.length > MAX_OBJECTS || places.length > MAX_PLACES, fetchedAt: Date.now() };
}
export function filterPlaces(places: Place[], category: Category, term = '') {
  if (!CATEGORIES.includes(category)) throw new NearbyError('invalid_search');
  const query = term.trim().slice(0, 100).toLocaleLowerCase();
  return places.filter(p => (category === 'all' || (category === 'emergency' ? p.emergencyCapability === 'yes' : p.category === category))
    && (!query || [p.name, p.category, CATEGORY_LABELS[p.category]].some(v => v?.toLocaleLowerCase().includes(query))));
}
export function markerPlaces(places: Place[], selected: string | null) {
  const limited = places.slice(0, 80), match = places.find(p => p.osmId === selected);
  if (match && !limited.includes(match)) return [...limited.slice(0, 79), match];
  return limited;
}

// Live Overpass client. Not used by the app since the offline snapshot below; kept (with its tests)
// for a possible future server-side refresh. Cache is owned by the screen session and cleared on leaving Nearby.
export function createNearbyService(fetcher: typeof fetch = fetch, now = Date.now, timeoutMs = 20000) {
  const cache = new Map<string, { result: NearbyResult; expires: number }>();
  const pending = new Map<string, Promise<NearbyResult>>();
  const controllers = new Set<AbortController>();
  let epoch = 0, nextRequest = 0;
  const cooldowns = [0, 0];
  const clear = () => { epoch++; cache.clear(); pending.clear(); for (const c of controllers) c.abort(); controllers.clear(); };
  const search = (origin: Point, radius: Radius, alternate = false, force = false): Promise<NearbyResult> => {
    try { validateSearch(origin, radius); } catch (e) { return Promise.reject(e); }
    // Numeric rounding is only query precision, never persistent location storage.
    const key = `${origin.latitude},${origin.longitude},${radius},${alternate}`;
    const active = pending.get(key); if (active) return active;
    const cached = cache.get(key); if (!force && cached && cached.expires > now()) return Promise.resolve(cached.result);
    if (now() < cooldowns[alternate ? 1 : 0]) return Promise.reject(new NearbyError('overloaded'));
    if (now() < nextRequest) return Promise.reject(new NearbyError('cooldown'));
    nextRequest = now() + 5000;
    const version = epoch, abort = new AbortController(); controllers.add(abort);
    let timedOut = false;
    const timer = setTimeout(() => { timedOut = true; abort.abort(); }, timeoutMs);
    const operation = (async () => {
      try {
        const response = await fetcher(ENDPOINTS[alternate ? 1 : 0], { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({ data: buildQuery(origin, radius) }).toString(), signal: abort.signal, credentials: 'omit', referrerPolicy: 'no-referrer', redirect: 'error' });
        if (version !== epoch) throw new NearbyError('cancelled');
        if (!response.ok) {
          if ([429, 502, 503, 504].includes(response.status)) {
            const retry = Number(response.headers.get('Retry-After'));
            cooldowns[alternate ? 1 : 0] = now() + Math.max(60000, Math.min(300000, Number.isFinite(retry) ? retry * 1000 : 60000));
          }
          await response.body?.cancel(); throw new NearbyError([429, 502, 503, 504].includes(response.status) ? 'overloaded' : 'unavailable');
        }
        const length = Number(response.headers.get('Content-Length'));
        if (length > 2000000) { await response.body?.cancel(); throw new NearbyError('too_large'); }
        let raw: string;
        if (response.body?.getReader) {
          const reader = response.body.getReader(); const chunks: Uint8Array[] = []; let size = 0;
          try {
            for (;;) { const part = await reader.read(); if (part.done) break; size += part.value.length; if (size > 2000000) throw new NearbyError('too_large'); chunks.push(part.value); }
            const bytes = new Uint8Array(size); let offset = 0; for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
            raw = new TextDecoder().decode(bytes);
          } finally { await reader.cancel().catch(() => {}); }
        } else { // Native fetch may buffer before exposing text; server/output limits remain in force.
          raw = await response.text(); if (raw.length > 1000000) throw new NearbyError('too_large');
        }
        if (timedOut) throw new NearbyError('timeout');
        if (version !== epoch) throw new NearbyError('cancelled');
        let body: unknown; try { body = JSON.parse(raw); } catch { throw new NearbyError('malformed'); }
        const result = { ...normalize(body, origin, radius), fetchedAt: now() };
        if (cache.size >= 3) cache.delete(cache.keys().next().value!);
        cache.set(key, { result, expires: now() + 120000 });
        return result;
      } catch (e) {
        if (timedOut) throw new NearbyError('timeout');
        if (version !== epoch) throw new NearbyError('cancelled');
        if (e instanceof NearbyError) throw e;
        throw new NearbyError(typeof navigator !== 'undefined' && navigator.onLine === false ? 'offline' : 'unavailable');
      } finally { clearTimeout(timer); controllers.delete(abort); if (version === epoch) pending.delete(key); }
    })();
    pending.set(key, operation); return operation;
  };
  return { search, clear };
}

// ---- Offline snapshot (default since Nov 2026: public Overpass servers were unreliable) ----
// The snapshot is OpenStreetMap data (© OpenStreetMap contributors, ODbL) built by
// scripts/build-nearby-snapshot.mjs. Searching happens entirely on the device: the origin is
// never sent anywhere, and results go through the same normalize() rules as live data.
export type SnapshotPlace = [type: string, id: number, lat: number, lon: number, tags: Record<string, string>];
export type NearbySnapshot = { format: 1; dataDate: string; coverage: [number, number][]; places: SnapshotPlace[] };
export function inCoverage(point: Point, outline: [number, number][]) {
  let inside = false;
  for (let i = 0, j = outline.length - 1; i < outline.length; j = i++) {
    const [xi, yi] = outline[i], [xj, yj] = outline[j];
    if ((yi > point.latitude) !== (yj > point.latitude)
      && point.longitude < (xj - xi) * (point.latitude - yi) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
function checkedSnapshot(value: unknown): NearbySnapshot {
  const s = row(value);
  if (s.format !== 1 || typeof s.dataDate !== 'string' || !Number.isFinite(Date.parse(s.dataDate))
    || !Array.isArray(s.coverage) || s.coverage.length < 3 || !Array.isArray(s.places)) throw new NearbyError('malformed');
  return s as unknown as NearbySnapshot;
}
export function searchSnapshot(snapshot: NearbySnapshot, origin: Point, radius: number, now = Date.now()): NearbyResult {
  validateSearch(origin, radius);
  if (!inCoverage(origin, snapshot.coverage)) throw new NearbyError('outside_coverage');
  // Cheap bounding box first, then exact great-circle distance.
  const dLat = radius / 111320, dLon = radius / (111320 * Math.max(0.01, Math.cos(origin.latitude * Math.PI / 180)));
  const near: { e: SnapshotPlace; m: number }[] = [];
  for (const e of snapshot.places) {
    if (!Array.isArray(e) || Math.abs(e[2] - origin.latitude) > dLat || Math.abs(e[3] - origin.longitude) > dLon) continue;
    const point = { latitude: e[2], longitude: e[3] };
    if (!validPoint(point)) continue;
    const m = distance(origin, point); if (m <= radius) near.push({ e, m });
  }
  // Keep the same object budget as the live query: closest first, one extra signals "limited".
  near.sort((a, b) => a.m - b.m);
  const elements = near.slice(0, MAX_OBJECTS + 1).map(({ e: [type, id, lat, lon, tags] }) =>
    type === 'node' ? { type, id, lat, lon, tags } : { type, id, center: { lat, lon }, tags });
  return { ...normalize({ elements }, origin, radius), fetchedAt: now, dataDate: snapshot.dataDate };
}
export function createSnapshotService(load: () => Promise<unknown> = () => import('./data/uae-health-places.json'), now = Date.now) {
  let loading: Promise<NearbySnapshot> | null = null;
  let epoch = 0;
  const snapshot = () => {
    loading ??= load().then(m => checkedSnapshot(row(m).default ?? m)).catch(e => {
      loading = null; throw e instanceof NearbyError ? e : new NearbyError('unavailable');
    });
    return loading;
  };
  const search = async (origin: Point, radius: Radius): Promise<NearbyResult> => {
    validateSearch(origin, radius);
    const version = epoch, data = await snapshot();
    if (version !== epoch) throw new NearbyError('cancelled');
    return searchSnapshot(data, origin, radius, now());
  };
  // The snapshot is public data; only the per-search origin is discarded on clear.
  return { search, clear: () => { epoch++; } };
}
