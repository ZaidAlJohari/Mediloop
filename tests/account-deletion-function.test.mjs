// delete-account Edge Function handler, against a fake Supabase (Auth, PostgREST, Storage).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadTypeScript } from './load-typescript.mjs';
const h = await loadTypeScript(new URL('../supabase/functions/delete-account/handler.ts', import.meta.url));
const read = p => readFileSync(new URL('../' + p, import.meta.url), 'utf8');

const ME = '11111111-1111-4111-8111-111111111111', OTHER = '22222222-2222-4222-8222-222222222222';
const env = { SUPABASE_URL: 'https://db.example/', SUPABASE_PUBLISHABLE_KEYS: JSON.stringify({ default: 'sb_publishable_test' }),
  SUPABASE_SECRET_KEYS: JSON.stringify({ default: 'sb_secret_test' }) };

/** A small fake of the hosted project. `objects` are full storage paths in medical-vault. */
function fakeSupabase({ objects = [], documents = [], user = { id: ME }, authStatus = 200, reservation = { allowed: true },
  bucketMissing = false, failDelete = false, ignoreDeletes = false, adminStatus = 200, purgeStatus = 200, pageSize } = {}) {
  const store = new Set(objects), calls = [];
  const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  const fetch = async (url, init = {}) => {
    const u = new URL(url), method = init.method ?? 'GET', headers = init.headers ?? {};
    const body = init.body ? JSON.parse(init.body) : undefined;
    calls.push({ method, path: u.pathname, search: u.search, headers, body });
    if (u.pathname === '/auth/v1/user') return authStatus === 200 ? json(user) : json({ msg: 'no' }, authStatus);
    if (u.pathname === '/rest/v1/rpc/reserve_account_deletion') return json(reservation);
    if (u.pathname === '/rest/v1/rpc/account_deletion_purge_vault_records') { const n = documents.filter(d => d.user_id === body.p_user).length; documents = documents.filter(d => d.user_id !== body.p_user); return purgeStatus === 200 ? json(n) : json({ message: 'x' }, purgeStatus); }
    if (u.pathname === '/rest/v1/medical_documents') return json(documents.filter(d => u.searchParams.get('user_id') === 'eq.' + d.user_id).map(d => ({ object_path: d.object_path })));
    if (u.pathname === '/storage/v1/object/list/medical-vault') {
      if (bucketMissing) return json({ statusCode: '404', error: 'Bucket not found', message: 'Bucket not found' }, 400);
      const prefix = body.prefix + '/', names = new Map();
      for (const p of store) if (p.startsWith(prefix)) { const rest = p.slice(prefix.length), i = rest.indexOf('/');
        names.set(i < 0 ? rest : rest.slice(0, i), i < 0 ? 'file-id' : null); }
      const all = [...names].sort().map(([name, id]) => ({ name, id })), limit = pageSize ?? body.limit;
      return json(all.slice(body.offset, body.offset + limit));
    }
    if (u.pathname === '/storage/v1/object/medical-vault' && method === 'DELETE') {
      if (failDelete) return json({ error: 'nope' }, 500);
      if (!ignoreDeletes) for (const p of body.prefixes) store.delete(p);
      return json(body.prefixes.map(name => ({ name })));
    }
    if (u.pathname.startsWith('/auth/v1/admin/users/') && method === 'DELETE') return json({}, adminStatus);
    return json({ error: 'unexpected ' + u.pathname }, 599);
  };
  return { store, calls, handler: h.createHandler({ env: n => env[n], fetch }) };
}
const post = (body = { confirm: 'DELETE' }, headers = { authorization: 'Bearer user.jwt' }) => new Request('https://fn.example/delete-account',
  { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: typeof body === 'string' ? body : JSON.stringify(body) });
const vault = (user, n) => Array.from({ length: n }, (_, i) => `${user}/doc-${String(i).padStart(4, '0')}/original.pdf`);

test('Deletes every Vault file of the caller, confirms the folder is empty, then deletes the auth user', async () => {
  const objects = [...vault(ME, 3), `${ME}/stray.png`, ...vault(OTHER, 2)];
  const { store, calls, handler } = fakeSupabase({ objects, documents: [{ user_id: ME, object_path: `${ME}/doc-0000/original.pdf` }] });
  const res = await handler(post());
  assert.equal(res.status, 200); assert.deepEqual(await res.json(), { deleted: true, files_deleted: 4 });
  assert.deepEqual([...store].sort(), vault(OTHER, 2), "only the caller's files are gone");
  const order = calls.map(c => `${c.method} ${c.path}`);
  const lastStorage = order.findLastIndex(c => c.includes('/storage/')), adminDelete = order.indexOf(`DELETE /auth/v1/admin/users/${ME}`);
  assert.ok(adminDelete > lastStorage, 'the account is deleted only after Storage is verified empty');
  assert.deepEqual(calls[adminDelete].body, { should_soft_delete: false });
  const reserveAt = order.indexOf('POST /rest/v1/rpc/reserve_account_deletion'), purgeAt = order.indexOf('POST /rest/v1/rpc/account_deletion_purge_vault_records');
  assert.ok(reserveAt >= 0 && reserveAt < purgeAt, 'rate limit counted before any deletion');
  assert.ok(purgeAt < order.findIndex(c => c.includes('/storage/')), 'Vault rows purged (uploads blocked) before files are listed and deleted');
  assert.deepEqual(calls[purgeAt].body, { p_user: ME }); assert.equal(calls[purgeAt].headers.apikey, 'sb_secret_test');
});
test('The caller is identified only by their own JWT, and the rate limit runs as the caller', async () => {
  const { calls, handler } = fakeSupabase({ objects: vault(ME, 1) });
  await handler(post());
  const auth = calls.find(c => c.path === '/auth/v1/user'), rpc = calls.find(c => c.path.endsWith('reserve_account_deletion'));
  for (const c of [auth, rpc]) { assert.equal(c.headers.Authorization, 'Bearer user.jwt'); assert.equal(c.headers.apikey, 'sb_publishable_test'); }
  assert.deepEqual(rpc.body, {}, 'no user id is passed to the database: it reads auth.uid()');
  for (const c of calls.filter(c => c.path.includes('/storage/') || c.path.includes('/admin/') || c.path === '/rest/v1/medical_documents' || c.path.endsWith('purge_vault_records'))) {
    assert.equal(c.headers.apikey, 'sb_secret_test'); assert.equal(c.headers.Authorization, undefined, 'the user JWT is never sent with the secret key');
  }
});
test('Refuses without a valid session, without the exact confirmation, or for anonymous users; nothing is deleted', async () => {
  const cases = [
    [post({ confirm: 'DELETE' }, {}), 401, 'unauthorized'],
    [post({ confirm: 'DELETE' }, { authorization: 'Basic x' }), 401, 'unauthorized'],
    [post({ confirm: 'delete' }), 400, 'confirmation_required'],
    [post({ confirm: 'DELETE', user_id: OTHER }), 400, 'confirmation_required'],
    [post({}), 400, 'confirmation_required'],
    [post('not json'), 400, 'confirmation_required'],
    [post('x'.repeat(2000)), 413, 'request_too_large'],
  ];
  for (const [req, status, error] of cases) {
    const { store, calls, handler } = fakeSupabase({ objects: vault(ME, 2) });
    const res = await handler(req);
    assert.equal(res.status, status, error); assert.deepEqual(await res.json(), { error });
    assert.equal(store.size, 2); assert.ok(!calls.some(c => c.method === 'DELETE'));
  }
  for (const opts of [{ authStatus: 401 }, { user: { id: ME, is_anonymous: true } }, { user: { id: 'not-a-uuid' } }]) {
    const { store, handler } = fakeSupabase({ objects: vault(ME, 2), ...opts });
    assert.equal((await handler(post())).status, 401); assert.equal(store.size, 2);
  }
  const wrongType = await fakeSupabase().handler(new Request('https://fn.example/x', { method: 'POST', headers: { authorization: 'Bearer a', 'content-type': 'text/plain' }, body: '{"confirm":"DELETE"}' }));
  assert.equal(wrongType.status, 415);
  assert.equal((await fakeSupabase().handler(new Request('https://fn.example/x'))).status, 405);
  assert.equal((await fakeSupabase().handler(new Request('https://fn.example/x', { method: 'OPTIONS' }))).status, 204);
});
test('Rate limited: 429 and nothing deleted', async () => {
  const { store, calls, handler } = fakeSupabase({ objects: vault(ME, 2), reservation: { allowed: false, reason: 'rate_limited' } });
  const res = await handler(post());
  assert.equal(res.status, 429); assert.deepEqual(await res.json(), { error: 'rate_limited' });
  assert.equal(store.size, 2); assert.ok(!calls.some(c => c.method === 'DELETE'));
});
test('If Vault files cannot be removed (or some remain), the account is NOT deleted, so the user can retry', async () => {
  for (const opts of [{ failDelete: true }, { ignoreDeletes: true }]) {
    const { calls, handler } = fakeSupabase({ objects: vault(ME, 2), ...opts });
    const res = await handler(post());
    assert.equal(res.status, 503); assert.deepEqual(await res.json(), { error: 'storage_cleanup_failed' });
    assert.ok(!calls.some(c => c.path.startsWith('/auth/v1/admin/')), 'auth user kept');
  }
  const { handler } = fakeSupabase({ objects: vault(ME, 1), adminStatus: 500 });
  assert.deepEqual(await (await handler(post())).json(), { error: 'account_delete_failed' });
  const purgeFails = fakeSupabase({ objects: vault(ME, 1), purgeStatus: 500 });
  assert.deepEqual(await (await purgeFails.handler(post())).json(), { error: 'storage_cleanup_failed' });
  assert.equal(purgeFails.store.size, 1); assert.ok(!purgeFails.calls.some(c => c.method === 'DELETE'));
});
test('Large Vaults are paged and batched; a missing bucket means no files; an already-deleted user counts as done', async () => {
  const many = fakeSupabase({ objects: vault(ME, 250), pageSize: 40 });
  const res = await many.handler(post());
  assert.equal(res.status, 200); assert.equal((await res.json()).files_deleted, 250); assert.equal(many.store.size, 0);
  const batches = many.calls.filter(c => c.method === 'DELETE' && c.path.includes('/storage/'));
  assert.equal(batches.length, 3); assert.ok(batches.every(b => b.body.prefixes.length <= 100));
  const noBucket = fakeSupabase({ bucketMissing: true });
  assert.equal((await noBucket.handler(post())).status, 200);
  assert.ok(noBucket.calls.some(c => c.path === `/auth/v1/admin/users/${ME}`));
  assert.equal((await fakeSupabase({ adminStatus: 404 }).handler(post())).status, 200);
});
test('Only paths inside the caller\'s own folder are ever deleted', async () => {
  assert.equal(h.ownPath(ME, `${ME}/a/original.pdf`), true);
  for (const bad of [`${OTHER}/a.pdf`, `${ME}`, `${ME}/../${OTHER}/a.pdf`, `${ME}//a`, `x${ME}/a`, `${ME}/./a`]) assert.equal(h.ownPath(ME, bad), false, bad);
  // A medical_documents row pointing elsewhere (should be impossible) is ignored.
  const { store, handler } = fakeSupabase({ objects: [...vault(OTHER, 1)], documents: [{ user_id: ME, object_path: vault(OTHER, 1)[0] }] });
  assert.equal((await handler(post())).status, 200); assert.equal(store.size, 1);
});
test('Misconfiguration fails closed; responses never echo secrets; the function logs nothing', async () => {
  for (const missing of ['SUPABASE_URL', 'SUPABASE_SECRET_KEYS', 'SUPABASE_PUBLISHABLE_KEYS']) {
    const handler = h.createHandler({ env: n => n === missing ? undefined : env[n], fetch: async () => { throw new Error('no calls expected'); } });
    const res = await handler(post());
    assert.equal(res.status, 503); assert.deepEqual(await res.json(), { error: 'unavailable' });
  }
  const res = await fakeSupabase({ objects: vault(ME, 1) }).handler(post());
  assert.doesNotMatch(JSON.stringify(await res.json()), /sb_secret|sb_publishable|jwt/);
  assert.equal(res.headers.get('cache-control'), 'no-store');
  const src = read('supabase/functions/delete-account/handler.ts') + read('supabase/functions/delete-account/index.js');
  assert.doesNotMatch(src.replace(/\/\/.*$/gm, ''), /console\./);
  const config = read('supabase/config.toml');
  assert.match(config, /\[functions\.delete-account\]\nenabled = true\n#[^\n]*\nverify_jwt = false\nentrypoint = "\.\/functions\/delete-account\/index\.js"/);
});
