// readiness-unsubscribe: the unsubscribe link in Readiness Check emails points here.
//   GET  /functions/v1/readiness-unsubscribe?t=<token>  (link click)
//   POST /functions/v1/readiness-unsubscribe?t=<token>  (RFC 8058 one-click from Gmail / Apple Mail)
// The token is an HMAC (READINESS_UNSUBSCRIBE_SECRET) over the response id, so it cannot be forged and
// can only ever unsubscribe that one address (readiness_unsubscribe sets unsubscribed = true for it).
// Supabase rewrites text/html GET responses from Edge Functions to text/plain on the default domain,
// so a GET answers with a 303 redirect to the static bilingual confirmation page instead of HTML.
// Nothing is logged.
import { verifyUnsubscribe } from '../_shared/readiness-token.ts';

export type Deps = { env: (name: string) => string | undefined; fetch: typeof fetch };
export const CONFIRM_PAGE = 'https://mediloop.expo.app/unsubscribed.html';
const BASE_HEADERS = { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow', 'Referrer-Policy': 'no-referrer' };
const redirect = (state: 'done' | 'invalid' | 'error') => new Response(null, { status: 303, headers: { ...BASE_HEADERS, Location: `${CONFIRM_PAGE}#${state}` } });
const json = (body: unknown, status = 200) => Response.json(body, { status, headers: BASE_HEADERS });

export function secretKey(raw: string | undefined) {
  try {
    const key = (JSON.parse(raw || '') as Record<string, unknown>).default;
    return typeof key === 'string' && /^sb_secret_[A-Za-z0-9_-]+$/.test(key) ? key : null;
  } catch { return null; }
}
export function createHandler(deps: Deps) {
  async function unsubscribe(token: string | null): Promise<'done' | 'invalid' | 'error'> {
    const base = deps.env('SUPABASE_URL')?.replace(/\/$/, ''), secret = secretKey(deps.env('SUPABASE_SECRET_KEYS'));
    const signing = deps.env('READINESS_UNSUBSCRIBE_SECRET');
    if (!base || !secret || !signing || signing.length < 32) return 'error';
    const id = await verifyUnsubscribe(token, signing);
    if (!id) return 'invalid';
    try {
      const response = await deps.fetch(base + '/rest/v1/rpc/readiness_unsubscribe', { method: 'POST', signal: AbortSignal.timeout(10000),
        headers: { apikey: secret, Authorization: `Bearer ${secret}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ p_id: id }) });
      if (!response.ok) return 'error';
      // false = the response was already deleted (12-month retention): no emails will go there either.
      await response.json();
      return 'done';
    } catch { return 'error'; }
  }
  return async (request: Request): Promise<Response> => {
    let token: string | null = null;
    try { token = new URL(request.url).searchParams.get('t'); } catch { token = null; }
    if (token !== null && token.length > 128) token = null;
    if (request.method === 'GET' || request.method === 'HEAD') return redirect(await unsubscribe(token));
    if (request.method === 'POST') {
      const state = await unsubscribe(token);
      return state === 'done' ? json({ ok: true }) : state === 'invalid' ? json({ error: 'not_found' }, 404) : json({ error: 'unavailable' }, 503);
    }
    return json({ error: 'method_not_allowed' }, 405);
  };
}
