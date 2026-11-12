import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadTypeScript } from './load-typescript.mjs';
const h = await loadTypeScript(new URL('../supabase/functions/passport-view/handler.ts', import.meta.url));
const TOKEN = 'AbCdEfGhIjKlMnOpQrStUv';
const env = { SUPABASE_URL: 'https://db.example', SUPABASE_SECRET_KEYS: JSON.stringify({ default: 'sb_secret_test' }), PASSPORT_VIEW_SALT: 's'.repeat(40) };
function setup(rpc = { ok: true, passport: { allergies: [] }, sections: ['allergies'], expires_at: 'x', updated_at: 'y' }, status = 200) {
  const calls = [];
  const handler = h.createHandler({ env: n => env[n], now: () => new Date('2026-11-14T10:00:00Z'),
    fetch: async (url, init) => { calls.push({ url, init, body: JSON.parse(init.body) }); return new Response(JSON.stringify(rpc), { status }); } });
  return { calls, handler };
}
const post = (body, headers = {}) => new Request('https://fn.example/passport-view', { method: 'POST', headers: { 'content-type': 'application/json', 'cf-connecting-ip': '203.0.113.7', ...headers }, body: typeof body === 'string' ? body : JSON.stringify(body) });

test('A valid token returns only what the database selected, with no-store and noindex headers', async () => {
  const { calls, handler } = setup();
  const res = await handler(post({ token: TOKEN }));
  assert.equal(res.status, 200); assert.deepEqual(await res.json(), { passport: { allergies: [] }, sections: ['allergies'], expires_at: 'x', updated_at: 'y' });
  assert.equal(res.headers.get('cache-control'), 'no-store'); assert.match(res.headers.get('x-robots-tag'), /noindex/); assert.equal(res.headers.get('referrer-policy'), 'no-referrer');
  assert.equal(calls.length, 1); assert.equal(calls[0].url, 'https://db.example/rest/v1/rpc/passport_view'); assert.equal(calls[0].init.headers.apikey, 'sb_secret_test');
  assert.equal(calls[0].body.p_token, TOKEN);
});
test('The IP is never sent: only a salted, daily-rotating SHA-256 of it', async () => {
  const { calls, handler } = setup();
  await handler(post({ token: TOKEN }));
  const sent = JSON.stringify(calls[0].body);
  assert.doesNotMatch(sent, /203\.0\.113\.7/); assert.match(calls[0].body.p_ip_hash, /^[0-9a-f]{64}$/);
  assert.equal(calls[0].body.p_ip_hash, await h.ipHash('203.0.113.7', env.PASSPORT_VIEW_SALT, '2026-11-14'));
  assert.notEqual(await h.ipHash('203.0.113.7', env.PASSPORT_VIEW_SALT, '2026-11-15'), calls[0].body.p_ip_hash, 'rotates daily');
  // Only the platform header counts; spoofable client headers are ignored.
  assert.equal(h.clientIp(new Request('https://x', { headers: { 'x-forwarded-for': '198.51.100.1', 'x-real-ip': '198.51.100.2' } })), null);
  assert.equal(h.clientIp(new Request('https://x', { headers: { 'cf-connecting-ip': '2001:db8::1', 'x-forwarded-for': '1.2.3.4' } })), '2001:db8::1');
  assert.equal(h.clientIp(new Request('https://x', { headers: { 'cf-connecting-ip': 'evil<script>' } })), null);
});
test('Without the platform IP header, the request is limited per token only (no IP hash sent)', async () => {
  const { calls, handler } = setup();
  await handler(new Request('https://fn.example/passport-view', { method: 'POST', headers: { 'content-type': 'application/json', 'x-forwarded-for': '203.0.113.9' }, body: JSON.stringify({ token: TOKEN }) }));
  assert.equal(calls[0].body.p_ip_hash, null); assert.doesNotMatch(JSON.stringify(calls[0].body), /203\.0\.113\.9/);
});
test('Malformed requests and bad tokens get the same generic 404 without touching the database', async () => {
  const { calls, handler } = setup();
  for (const body of [{ token: 'short' }, { token: TOKEN, extra: 1 }, { token: 123 }, 'not json', '[]', JSON.stringify({ token: TOKEN + 'x' }), 'x'.repeat(600)]) {
    const res = await handler(post(body)); assert.equal(res.status, 404, String(body).slice(0, 30)); assert.deepEqual(await res.json(), { error: 'not_found' });
  }
  assert.equal(calls.length, 0);
});
test('Unknown/expired/revoked look identical; rate limits return 429; failures are 503; only POST', async () => {
  for (const reason of ['not_found', 'whatever']) { const res = await setup({ ok: false, reason }).handler(post({ token: TOKEN })); assert.equal(res.status, 404); assert.deepEqual(await res.json(), { error: 'not_found' }); }
  assert.equal((await setup({ ok: false, reason: 'rate_limited' }).handler(post({ token: TOKEN }))).status, 429);
  assert.equal((await setup({}, 500).handler(post({ token: TOKEN }))).status, 503);
  assert.equal((await setup().handler(new Request('https://x', { method: 'GET' }))).status, 405);
  assert.equal((await setup().handler(new Request('https://x', { method: 'OPTIONS' }))).status, 204);
});
test('Refuses to run without a server secret or a long salt (never falls back to something weaker)', async () => {
  for (const missing of ['SUPABASE_SECRET_KEYS', 'PASSPORT_VIEW_SALT']) {
    const handler = h.createHandler({ env: n => n === missing ? undefined : env[n], fetch: async () => { throw new Error('should not fetch'); } });
    assert.equal((await handler(post({ token: TOKEN }))).status, 503);
  }
  const short = h.createHandler({ env: n => n === 'PASSPORT_VIEW_SALT' ? 'short' : env[n], fetch: async () => { throw new Error('no'); } });
  assert.equal((await short(post({ token: TOKEN }))).status, 503);
  const cfg = readFileSync(new URL('../supabase/config.toml', import.meta.url), 'utf8');
  assert.match(cfg, /\[functions\.passport-view\][\s\S]*verify_jwt = false/);
});
