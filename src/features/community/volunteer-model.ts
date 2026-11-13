// Volunteer map logic (pure, unit-tested in tests/volunteer-map.test.mjs).
// Three real sources only:
//  * places: permanent blood donation centres / blood banks, Red Crescent and volunteering centres
//    from the OpenStreetMap snapshot (scripts/build-volunteer-places.mjs);
//  * checked places: entered by hand from an official source, with the link and check date
//    (checked-places.ts, data/uae-checked-places.json);
//  * campaigns: dated campaigns entered by the MediLoop team from official announcements, each with
//    a source link; the database hides them automatically after their end date.
// Nothing is invented. Distances are straight-line from the chosen emirate or a one-time location.
export type EmirateId = 'abu_dhabi' | 'dubai' | 'sharjah' | 'ajman' | 'umm_al_quwain' | 'ras_al_khaimah' | 'fujairah';
export type Point = { latitude: number; longitude: number };
// City centres, used as the starting point when someone picks an emirate instead of their location.
export const EMIRATES: readonly { id: EmirateId; label: string; latitude: number; longitude: number }[] = [
  { id: 'abu_dhabi', label: 'Abu Dhabi', latitude: 24.4539, longitude: 54.3773 },
  { id: 'dubai', label: 'Dubai', latitude: 25.2048, longitude: 55.2708 },
  { id: 'sharjah', label: 'Sharjah', latitude: 25.3463, longitude: 55.4209 },
  { id: 'ajman', label: 'Ajman', latitude: 25.4052, longitude: 55.5136 },
  { id: 'umm_al_quwain', label: 'Umm Al Quwain', latitude: 25.5647, longitude: 55.5552 },
  { id: 'ras_al_khaimah', label: 'Ras Al Khaimah', latitude: 25.7895, longitude: 55.9432 },
  { id: 'fujairah', label: 'Fujairah', latitude: 25.1288, longitude: 56.3265 },
];
export const OPPORTUNITY_TYPES = ['blood_donation', 'red_crescent', 'donation_dropoff', 'volunteer_centre', 'community', 'environment', 'education',
  'health_awareness', 'elderly', 'emergency_official', 'other'] as const;
export type OpportunityType = typeof OPPORTUNITY_TYPES[number];
export const TYPE_LABELS: Record<OpportunityType, string> = {
  blood_donation: 'Blood donation', red_crescent: 'Red Crescent', donation_dropoff: 'Donation drop-off', volunteer_centre: 'Volunteering centre', community: 'Community',
  environment: 'Environment', education: 'Education', health_awareness: 'Health awareness', elderly: 'Elderly care',
  emergency_official: 'Official emergency response', other: 'Other',
};
export const CAMPAIGN_CATEGORIES = ['blood_donation', 'community', 'environment', 'education', 'health_awareness', 'elderly', 'emergency_official', 'other'] as const;
export const VOLUNTEERS_AE_URL = 'https://www.volunteers.ae/en/search';
export const CLOSEST_RADIUS_KM = 35, CLOSEST_LIMIT = 25;

export type Opportunity = {
  id: string; kind: 'place' | 'campaign' | 'checked'; type: OpportunityType; title: string; organisation: string | null;
  emirate: EmirateId | null; latitude: number | null; longitude: number | null;
  startsOn: string | null; endsOn: string | null; sourceUrl: string | null; address: string | null; phone: string | null;
  openingHours: string | null;
  checkedOn: string | null; // checked places only: when the official source was last checked
};
export type Listed = Opportunity & { distanceKm: number | null };

export function distanceKm(a: Point, b: Point) {
  const r = Math.PI / 180, p = (b.latitude - a.latitude) * r, l = (b.longitude - a.longitude) * r;
  const h = Math.sin(p / 2) ** 2 + Math.cos(a.latitude * r) * Math.cos(b.latitude * r) * Math.sin(l / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(Math.min(1, Math.max(0, h))));
}
export function safeHttps(url: unknown): string | null {
  if (typeof url !== 'string' || url.length > 500) return null;
  try { const u = new URL(url.trim()); return u.protocol === 'https:' && !u.username && !u.password ? u.toString() : null; } catch { return null; }
}
const text = (v: unknown, max = 200) => typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null;

type Tags = Record<string, string | undefined>;
const BLOOD = /\bblood\s*(bank|donation|donor|transfusion)|بنك\s*الدم|التبرع\s*بالدم|نقل\s*الدم/i;
const CRESCENT = /red\s*crescent|الهلال\s*الأحمر/i;
export function placeType(tags: Tags): OpportunityType {
  const names = [tags.name, tags['name:en'], tags['name:ar'], tags.operator, tags.brand].filter(Boolean).join(' ');
  if (tags.healthcare === 'blood_donation' || tags.amenity === 'blood_donation' || tags['healthcare:speciality'] === 'blood_bank' || BLOOD.test(names)) return 'blood_donation';
  // A charity shop/warehouse (only reviewed ones are in the snapshot) is a place to drop off donated goods.
  if (tags.shop === 'charity') return 'donation_dropoff';
  if (CRESCENT.test(names)) return 'red_crescent';
  return 'volunteer_centre';
}
const isEmirate = (v: unknown): v is EmirateId => EMIRATES.some(e => e.id === v);
/**
 * A snapshot row: [osmType, osmId, lat, lon, tags, emirate]. The emirate is worked out at build time from
 * the real OSM emirate boundaries; it is never guessed here (the nearest city centre put Al Ain in Fujairah).
 */
export function placeFromSnapshot(row: unknown, language: 'en' | 'ar' = 'en'): Opportunity | null {
  if (!Array.isArray(row) || (row.length !== 5 && row.length !== 6)) return null;
  const [osmType, id, latitude, longitude, raw, emirate] = row as [unknown, unknown, unknown, unknown, unknown, unknown];
  if (typeof latitude !== 'number' || typeof longitude !== 'number' || !Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;
  const tags = (raw && typeof raw === 'object' ? raw : {}) as Tags;
  const title = text(language === 'ar' ? tags['name:ar'] ?? tags.name ?? tags['name:en'] : tags['name:en'] ?? tags.name ?? tags['name:ar']);
  const address = text(tags['addr:full']) ?? ([tags['addr:street'], tags['addr:suburb'], tags['addr:city']].filter(Boolean).join(', ') || null);
  return { id: `osm:${String(osmType)}:${String(id)}`, kind: 'place', type: placeType(tags), title: title ?? '', organisation: text(tags.operator),
    emirate: isEmirate(emirate) ? emirate : null, latitude, longitude, startsOn: null, endsOn: null,
    sourceUrl: safeHttps(tags.website ?? tags['contact:website']), address, phone: text(tags.phone ?? tags['contact:phone'], 40),
    openingHours: text(tags.opening_hours, 120), checkedOn: null };
}
export type CampaignRow = { id: string; title: string; organisation: string; category: string; emirate: string; venue: string | null;
  latitude: number | null; longitude: number | null; starts_on: string; ends_on: string; source_url: string };
export function campaignFromRow(row: CampaignRow): Opportunity | null {
  const type = (CAMPAIGN_CATEGORIES as readonly string[]).includes(row.category) ? row.category as OpportunityType : null;
  const emirate = EMIRATES.some(e => e.id === row.emirate) ? row.emirate as EmirateId : null;
  const sourceUrl = safeHttps(row.source_url);
  if (!type || !emirate || !sourceUrl || !text(row.title)) return null;
  const hasPoint = typeof row.latitude === 'number' && typeof row.longitude === 'number';
  return { id: `campaign:${row.id}`, kind: 'campaign', type, title: text(row.title)!, organisation: text(row.organisation), emirate,
    latitude: hasPoint ? row.latitude : null, longitude: hasPoint ? row.longitude : null, startsOn: row.starts_on, endsOn: row.ends_on,
    sourceUrl, address: text(row.venue), phone: null, openingHours: null, checkedOn: null };
}

export type SortKey = 'distance' | 'type' | 'date';
export function listOpportunities(items: readonly Opportunity[], { origin, emirate, mode, type, sort, today }: {
  origin: Point; emirate: EmirateId | null; mode: 'closest' | 'all'; type: OpportunityType | 'all'; sort: SortKey; today: string;
}): Listed[] {
  const current = items.filter(o => !o.endsOn || o.endsOn >= today);
  let list: Listed[] = current.filter(o => type === 'all' || o.type === type).map(o => ({ ...o,
    distanceKm: o.latitude !== null && o.longitude !== null ? distanceKm(origin, { latitude: o.latitude, longitude: o.longitude }) : null }));
  if (mode === 'closest') {
    const near = list.filter(o => o.distanceKm !== null && o.distanceKm <= CLOSEST_RADIUS_KM)
      .sort((a, b) => a.distanceKm! - b.distanceKm!).slice(0, CLOSEST_LIMIT);
    // Campaigns without an exact venue still belong to their emirate.
    const inEmirate = emirate ? list.filter(o => o.distanceKm === null && o.emirate === emirate) : [];
    list = [...near, ...inEmirate];
  }
  const byDistance = (a: Listed, b: Listed) => (a.distanceKm ?? Infinity) - (b.distanceKm ?? Infinity);
  const byType = (a: Listed, b: Listed) => OPPORTUNITY_TYPES.indexOf(a.type) - OPPORTUNITY_TYPES.indexOf(b.type);
  const byDate = (a: Listed, b: Listed) => (a.startsOn ?? '9999') .localeCompare(b.startsOn ?? '9999');
  const order = sort === 'type' ? [byType, byDistance] : sort === 'date' ? [byDate, byDistance] : [byDistance, byType];
  return list.sort((a, b) => { for (const f of order) { const r = f(a, b); if (r) return r; } return a.id.localeCompare(b.id); });
}
export function directionsUrl(o: Pick<Opportunity, 'latitude' | 'longitude'>) {
  if (o.latitude === null || o.longitude === null) return null;
  const lat = o.latitude.toFixed(6), lon = o.longitude.toFixed(6);
  return `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lon}#map=17/${lat}/${lon}`;
}
