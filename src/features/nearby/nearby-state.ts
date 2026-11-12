import type { Category, NearbyResult, Origin, Radius } from './nearby-data';
export type LocationFailure = 'denied' | 'services_disabled' | 'location_unavailable' | 'location_timeout' | 'web_unavailable';
export type NearbyPhase = 'idle' | 'locating' | 'loading' | 'ready' | 'error';
export type NearbyState = { phase: NearbyPhase; origin: Origin | null; radius: Radius; category: Category;
  result: NearbyResult | null; error: string | null; selected: string | null; alternate: boolean };
export const NEARBY_ERRORS = {
  denied: { title: 'Location permission is off', detail: 'Allow foreground location in your device or browser settings, then try again.' },
  services_disabled: { title: 'Location services are off', detail: 'Turn on location services in your device settings, then try again.' },
  location_unavailable: { title: 'Location is unavailable', detail: 'Move somewhere with a clearer signal and try again.' },
  location_timeout: { title: 'Finding your location took too long', detail: 'Try again when your device has a clearer signal.' },
  web_unavailable: { title: 'This browser cannot share location', detail: 'Use a browser that supports location on HTTPS or localhost.' },
  offline: { title: 'You appear to be offline', detail: 'Connect to the internet, then retry your search.' },
  timeout: { title: 'The care search took too long', detail: 'Retry in a moment.' },
  overloaded: { title: 'The care search is busy', detail: 'Wait a little, then retry.' },
  malformed: { title: 'The care data could not be read', detail: 'No unverified results are shown. Update the app, then retry.' },
  too_large: { title: 'This area returned too much data', detail: 'Try a smaller radius to keep the search manageable.' },
  cooldown: { title: 'Please wait a moment', detail: 'Leave at least five seconds between searches, then retry.' },
  unavailable: { title: 'Care search is unavailable', detail: 'The built-in care directory could not load. Close Nearby, reopen it and retry.' },
  outside_coverage: { title: 'Nearby covers the UAE for now', detail: 'Your location looks outside the UAE. For immediate help, contact local emergency services.' },
} as const satisfies Record<string, { title: string; detail: string }>;
export type ForegroundIO = { available: () => boolean; services: () => Promise<boolean>;
  permission: () => Promise<{ granted: boolean }>; position: () => Promise<Origin> };
export async function foregroundFix(io: ForegroundIO, timeoutMs = 15000): Promise<Origin> {
  if (!io.available()) throw { code: 'web_unavailable' };
  if (!await io.services()) throw { code: 'services_disabled' };
  const permission = await io.permission();
  if (!permission.granted) throw { code: 'denied' };
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const point = await Promise.race([io.position(), new Promise<never>((_, reject) => { timer = setTimeout(() => reject({ code: 'location_timeout' }), timeoutMs); })]);
    if (!Number.isFinite(point.latitude) || !Number.isFinite(point.longitude) || Math.abs(point.latitude) > 90 || Math.abs(point.longitude) > 180) throw { code: 'location_unavailable' };
    return { latitude: point.latitude, longitude: point.longitude, accuracy: typeof point.accuracy === 'number' && Number.isFinite(point.accuracy) && point.accuracy >= 0 ? point.accuracy : null };
  } finally { clearTimeout(timer); }
}
export function createNearbyController(io: { locate: () => Promise<Origin>; search: (origin: Origin, radius: Radius, alternate: boolean, force: boolean) => Promise<NearbyResult>; clear: () => void }) {
  const initial = (): NearbyState => ({ phase: 'idle', origin: null, radius: 5000, category: 'all', result: null, error: null, selected: null, alternate: false });
  let state = initial(), generation = 0;
  const listeners = new Set<() => void>();
  const publish = (patch: Partial<NearbyState>) => { state = { ...state, ...patch }; listeners.forEach(f => f()); };
  const busy = () => state.phase === 'locating' || state.phase === 'loading';
  const fail = (error: unknown, fallback: string) => {
    const code = error && typeof error === 'object' && 'code' in error ? String(error.code) : fallback;
    publish({ phase: 'error', error: Object.hasOwn(NEARBY_ERRORS, code) ? code : fallback, result: null, selected: null });
  };
  const fetchPlaces = async (version: number, force: boolean) => {
    if (!state.origin || version !== generation) return;
    publish({ phase: 'loading', error: null, result: null, selected: null });
    try {
      const result = await io.search(state.origin, state.radius, state.alternate, force);
      if (version === generation) publish({ phase: 'ready', result });
    } catch (e) { if (version === generation) fail(e, 'unavailable'); }
  };
  return {
    snapshot: () => state,
    subscribe: (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; },
    async useLocation() {
      if (busy()) return; const version = ++generation;
      publish({ phase: 'locating', error: null, origin: null, result: null, selected: null });
      try { const origin = await io.locate(); if (version !== generation) return; publish({ origin }); }
      catch (e) { if (version === generation) fail(e, 'location_unavailable'); return; }
      await fetchPlaces(version, false);
    },
    async radius(radius: Radius) {
      if (![5000,10000,20000].includes(radius) || busy() || radius === state.radius) return;
      publish({ radius }); if (state.origin) await fetchPlaces(++generation, false);
    },
    category(category: Category) {
      if (!['all','hospital','clinic','doctors','pharmacy','emergency'].includes(category)) return;
      publish({ category, selected: null });
    },
    select(id: string | null) { if (id === null || state.result?.places.some(p => p.osmId === id)) publish({ selected: id }); },
    async refresh(alternate = state.alternate) {
      if (busy() || !state.origin) return;
      publish({ alternate }); await fetchPlaces(++generation, true);
    },
    clear() { generation++; io.clear(); state = initial(); listeners.forEach(f => f()); },
  };
}
