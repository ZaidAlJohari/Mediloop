// Health Passport share links: pure model (unit-tested).
export const SHARE_SECTIONS = ['identity', 'blood_group', 'allergies', 'medications', 'conditions', 'contacts', 'notes'] as const;
export type ShareSection = typeof SHARE_SECTIONS[number];
/** Default: what a paramedic needs most. Name/date of birth and notes are off until the owner adds them. */
export const DEFAULT_SECTIONS: readonly ShareSection[] = ['blood_group', 'allergies', 'medications', 'conditions', 'contacts'];
export const SECTION_LABELS = { identity: 'Name and date of birth', blood_group: 'Blood group', allergies: 'Allergies', medications: 'Current medications',
  conditions: 'Conditions', contacts: 'Emergency contacts', notes: 'Notes' } as const satisfies Record<ShareSection, string>;
export const EXPIRY_HOURS = [1, 24, 168] as const;
export type ExpiryHours = typeof EXPIRY_HOURS[number];
export const EXPIRY_LABELS = { 1: '1 hour', 24: '24 hours', 168: '7 days' } as const satisfies Record<ExpiryHours, string>;
export const SHARE_ORIGIN = 'https://mediloop.expo.app';
export const TOKEN_PATTERN = /^[A-Za-z0-9_-]{22}$/;
/**
 * The token lives in the URL fragment (after #). Browsers never send the fragment to a server and
 * never include it in Referer, so it cannot appear in hosting/CDN logs, paths or query strings.
 */
export function shareUrl(token: string, origin: string = SHARE_ORIGIN) {
  if (!TOKEN_PATTERN.test(token)) throw new Error('invalid token');
  return `${shareOrigin(origin)}/p#${token}`;
}
/** Production, or an EAS Hosting preview of it (mediloop--<id>.expo.app). */
const MEDILOOP_ORIGIN = /^https:\/\/mediloop(?:--[a-z0-9]+(?:-[a-z0-9]+)*)?\.expo\.app$/;
/**
 * Where share links point. On web, the site the owner is using (so a preview's links open on that
 * preview), but only for MediLoop's own hosting; anything else (native, localhost, other hosts)
 * gets the production origin.
 */
export function shareOrigin(current: string | null | undefined) {
  return typeof current === 'string' && MEDILOOP_ORIGIN.test(current) ? current : SHARE_ORIGIN;
}
/** Read the token from location.hash ("#<token>"); anything else is not a token. */
export function tokenFromHash(hash: string | null | undefined): string | null {
  const t = (hash ?? '').replace(/^#/, '');
  return TOKEN_PATTERN.test(t) ? t : null;
}
export type Share = { id: string; sections: ShareSection[]; expires_at: string; revoked_at: string | null; created_at: string; view_count: number; last_viewed_at: string | null };
export function isActive(s: Pick<Share, 'revoked_at' | 'expires_at'>, now = Date.now()) { return !s.revoked_at && Date.parse(s.expires_at) > now; }
/** Shape-check the public response before rendering anything from it. */
export type SharedPassport = { name?: string | null; date_of_birth?: string | null; blood_group?: string | null; blood_group_documented?: boolean;
  allergies?: unknown[]; medications?: unknown[]; conditions?: unknown[]; contacts?: unknown[]; notes?: string };
export function parseShared(body: unknown): { passport: SharedPassport; sections: ShareSection[]; expires_at: string; updated_at: string | null } | null {
  if (!body || typeof body !== 'object') return null;
  const b = body as Record<string, unknown>;
  const sections = Array.isArray(b.sections) ? b.sections.filter((s): s is ShareSection => (SHARE_SECTIONS as readonly string[]).includes(s as string)) : [];
  if (!sections.length || typeof b.expires_at !== 'string' || !b.passport || typeof b.passport !== 'object') return null;
  const p = b.passport as Record<string, unknown>, out: SharedPassport = {};
  const list = (v: unknown) => Array.isArray(v) ? v.filter(x => x && typeof x === 'object' && typeof (x as { name?: unknown }).name === 'string').slice(0, 30) : [];
  if (sections.includes('identity')) { out.name = typeof p.name === 'string' ? p.name : null; out.date_of_birth = typeof p.date_of_birth === 'string' ? p.date_of_birth : null; }
  if (sections.includes('blood_group')) { out.blood_group = typeof p.blood_group === 'string' ? p.blood_group : null; out.blood_group_documented = p.blood_group_documented === true; }
  for (const k of ['allergies', 'medications', 'conditions', 'contacts'] as const) if (sections.includes(k)) out[k] = list(p[k]);
  if (sections.includes('notes')) out.notes = typeof p.notes === 'string' ? p.notes : '';
  return { passport: out, sections, expires_at: b.expires_at, updated_at: typeof b.updated_at === 'string' ? b.updated_at : null };
}
