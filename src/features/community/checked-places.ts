// Checked places: blood donation centres, Red Crescent branches and donation drop-offs that MediLoop has
// checked by hand against an official source (pure, unit-tested in tests/checked-places.test.mjs).
// The list lives in data/uae-checked-places.json and is reviewed in git like code. Nothing is invented:
// every entry needs an official https source and the date it was checked; entries that fail any rule
// are never shown. The emirate is cross-checked against the real OSM boundaries by
// scripts/check-checked-places.mjs (needs the OSM extract).
import { EMIRATES, safeHttps, type EmirateId, type Opportunity, type OpportunityType } from './volunteer-model';

export const CHECKED_TYPES = ['blood_donation_centre', 'red_crescent_branch', 'donation_dropoff'] as const;
export type CheckedType = typeof CHECKED_TYPES[number];
const AS_OPPORTUNITY: Record<CheckedType, OpportunityType> = {
  blood_donation_centre: 'blood_donation', red_crescent_branch: 'red_crescent', donation_dropoff: 'donation_dropoff',
};
export type CheckedPlace = {
  id: string;                 // stable slug, e.g. "dha-dubai-blood-donation-centre"
  type: CheckedType;
  name_en: string; name_ar: string;
  emirate: EmirateId;
  address_en: string; address_ar: string | null;
  latitude: number; longitude: number;
  opening_hours: string | null;   // as published by the source, or null if not published
  source_url: string;             // official page the details were checked against (https only)
  checked_on: string;             // YYYY-MM-DD
  osm_id: string | null;          // "node/123" etc.: hides the same place from the OSM snapshot
};
const FIELDS = ['id', 'type', 'name_en', 'name_ar', 'emirate', 'address_en', 'address_ar', 'latitude', 'longitude', 'opening_hours', 'source_url', 'checked_on', 'osm_id'];

// Same approximate UAE outline as the OSM snapshots (scripts/build-nearby-snapshot.mjs, tested equal).
export const UAE_OUTLINE: readonly (readonly [number, number])[] = [[51.45, 24.15], [52.6, 22.85], [55.2, 22.55], [55.9, 23.75], [56.05, 24.1], [56.42, 24.85],
  [56.42, 25.7], [56.2, 26.15], [55.3, 26.15], [53, 25.95], [52.1, 25.2]];
export function inUAE(latitude: number, longitude: number) {
  let inside = false;
  for (let i = 0, j = UAE_OUTLINE.length - 1; i < UAE_OUTLINE.length; j = i++) {
    const [xi, yi] = UAE_OUTLINE[i], [xj, yj] = UAE_OUTLINE[j];
    if ((yi > latitude) !== (yj > latitude) && longitude < (xj - xi) * (latitude - yi) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

const str = (v: unknown, max: number) => typeof v === 'string' && v.trim().length > 0 && v.length <= max;
const ARABIC = /[؀-ۿ]/;
function validDate(v: unknown): v is string {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const d = new Date(v + 'T00:00:00Z');
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
}

/** Every reason an entry is rejected (empty when it is valid). `today` is YYYY-MM-DD (UAE). */
export function checkedPlaceProblems(raw: unknown, today: string): string[] {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return ['not an object'];
  const p = raw as Record<string, unknown>, out: string[] = [];
  for (const k of Object.keys(p)) if (!FIELDS.includes(k)) out.push(`unknown field "${k}"`);
  for (const k of FIELDS) if (!(k in p)) out.push(`missing "${k}"`);
  if (typeof p.id !== 'string' || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(p.id) || p.id.length > 80) out.push('id must be a lowercase slug');
  if (!(CHECKED_TYPES as readonly unknown[]).includes(p.type)) out.push('unknown type');
  if (!str(p.name_en, 120)) out.push('name_en is required');
  if (!str(p.name_ar, 120) || !ARABIC.test(p.name_ar as string)) out.push('name_ar is required and must be Arabic');
  if (!EMIRATES.some(e => e.id === p.emirate)) out.push('unknown emirate');
  if (!str(p.address_en, 240)) out.push('address_en is required');
  if (p.address_ar !== null && !(str(p.address_ar, 240) && ARABIC.test(p.address_ar as string))) out.push('address_ar must be Arabic text or null');
  const coords = typeof p.latitude === 'number' && typeof p.longitude === 'number' && Number.isFinite(p.latitude) && Number.isFinite(p.longitude);
  if (!coords) out.push('latitude and longitude must be numbers');
  else if (!inUAE(p.latitude as number, p.longitude as number)) out.push('coordinates are outside the UAE');
  if (p.opening_hours !== null && !str(p.opening_hours, 200)) out.push('opening_hours must be text or null');
  if (typeof p.source_url !== 'string' || !p.source_url.trim().toLowerCase().startsWith('https://') || !safeHttps(p.source_url)) out.push('source_url must be an https link');
  if (!validDate(p.checked_on)) out.push('checked_on must be a YYYY-MM-DD date');
  else if (p.checked_on > today) out.push('checked_on is in the future');
  if (p.osm_id !== null && (typeof p.osm_id !== 'string' || !/^(node|way|relation)\/\d+$/.test(p.osm_id))) out.push('osm_id must be like "node/123" or null');
  return out;
}

/** Valid entries only (also drops repeated ids); anything else is never shown. */
export function validCheckedPlaces(list: unknown, today: string): CheckedPlace[] {
  if (!Array.isArray(list)) return [];
  const seen = new Set<string>();
  return list.filter((p): p is CheckedPlace => {
    if (checkedPlaceProblems(p, today).length) return false;
    if (seen.has((p as CheckedPlace).id)) return false;
    seen.add((p as CheckedPlace).id); return true;
  });
}

export function checkedToOpportunity(p: CheckedPlace, language: 'en' | 'ar' = 'en'): Opportunity {
  return { id: `checked:${p.id}`, kind: 'checked', type: AS_OPPORTUNITY[p.type], title: language === 'ar' ? p.name_ar : p.name_en,
    organisation: null, emirate: p.emirate, latitude: p.latitude, longitude: p.longitude, startsOn: null, endsOn: null,
    sourceUrl: safeHttps(p.source_url), address: language === 'ar' ? p.address_ar ?? p.address_en : p.address_en, phone: null,
    openingHours: p.opening_hours, checkedOn: p.checked_on };
}

/** Checked places first-class; an OSM place they name in osm_id is hidden so it is not listed twice. */
export function withCheckedPlaces(osm: readonly Opportunity[], checked: readonly CheckedPlace[], language: 'en' | 'ar' = 'en'): Opportunity[] {
  const replaced = new Set(checked.map(p => p.osm_id).filter(Boolean).map(id => `osm:${id!.replace('/', ':')}`));
  return [...checked.map(p => checkedToOpportunity(p, language)).filter(o => !!o.sourceUrl), ...osm.filter(o => !replaced.has(o.id))];
}

/** The site name shown next to a checked place, e.g. "dha.gov.ae". */
export function sourceSite(url: string) {
  try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return null; }
}
