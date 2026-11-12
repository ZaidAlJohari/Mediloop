// passport-view: public, read-only view of a Health Passport share link. verify_jwt is off on
// purpose (signed-out paramedics/doctors use it), so every check is done here and in SQL:
// * only POST {"token": <22-char base64url>}; anything else gets the same generic answer;
// * the database function (service_role only) checks the token's SHA-256 hash, expiry and
//   revocation, returns ONLY the owner's selected sections, counts the view and rate-limits;
// * the caller's IP (platform header cf-connecting-ip only) is never sent or stored: only a salted,
//   daily-rotating SHA-256 of it is used
//   for rate limiting, and those rows are deleted within the hour;
// * responses are no-store and noindex.
export type Deps = { env: (name: string) => string | undefined; fetch: typeof fetch; now?: () => Date };
const TOKEN = /^[A-Za-z0-9_-]{22}$/;
const HEADERS = {
  'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow', 'Referrer-Policy': 'no-referrer',
};
const reply = (body: unknown, status = 200) => Response.json(body, { status, headers: HEADERS });
const NOT_FOUND = () => reply({ error: 'not_found' }, 404);

export function secretKey(raw: string | undefined) {
  try {
    const key = (JSON.parse(raw || '') as Record<string, unknown>).default;
    return typeof key === 'string' && /^sb_secret_[A-Za-z0-9_-]+$/.test(key) ? key : null;
  } catch { return null; }
}
/**
 * The caller's address as set by the platform edge (Cloudflare's cf-connecting-ip). Client-supplied
 * x-forwarded-for / x-real-ip are ignored because a caller can set them to dodge the per-IP limit.
 * null when absent: the request is then limited per token only.
 */
export function clientIp(request: Request): string | null {
  const cf = request.headers.get('cf-connecting-ip')?.trim();
  return cf && cf.length <= 64 && /^[0-9a-fA-F:.]+$/.test(cf) ? cf : null;
}
export async function ipHash(ip: string, salt: string, day: string) {
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${salt}:${day}:${ip}`)));
  return Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
}
export function createHandler(deps: Deps) {
  return async (request: Request): Promise<Response> => {
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: HEADERS });
    if (request.method !== 'POST') return reply({ error: 'method_not_allowed' }, 405);
    let token: unknown;
    try {
      const text = await request.text();
      if (text.length > 512) return NOT_FOUND();
      const body = JSON.parse(text) as Record<string, unknown>;
      if (!body || typeof body !== 'object' || Array.isArray(body) || Object.keys(body).some(k => k !== 'token')) return NOT_FOUND();
      token = body.token;
    } catch { return NOT_FOUND(); }
    if (typeof token !== 'string' || !TOKEN.test(token)) return NOT_FOUND();
    const base = deps.env('SUPABASE_URL')?.replace(/\/$/, ''), secret = secretKey(deps.env('SUPABASE_SECRET_KEYS')), salt = deps.env('PASSPORT_VIEW_SALT');
    if (!base || !secret || !salt || salt.length < 32) return reply({ error: 'unavailable' }, 503);
    const day = (deps.now?.() ?? new Date()).toISOString().slice(0, 10);
    const ip = clientIp(request);
    let result: { ok?: boolean; reason?: string; passport?: unknown; sections?: unknown; expires_at?: unknown; updated_at?: unknown };
    try {
      const response = await deps.fetch(base + '/rest/v1/rpc/passport_view', { method: 'POST',
        headers: { apikey: secret, 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(10000),
        body: JSON.stringify({ p_token: token, p_ip_hash: ip ? await ipHash(ip, salt, day) : null }) });
      if (!response.ok) return reply({ error: 'unavailable' }, 503);
      result = await response.json();
    } catch { return reply({ error: 'unavailable' }, 503); }
    if (result?.ok === true) return reply({ passport: result.passport, sections: result.sections, expires_at: result.expires_at, updated_at: result.updated_at });
    if (result?.reason === 'rate_limited') return reply({ error: 'rate_limited' }, 429);
    return NOT_FOUND();
  };
}
