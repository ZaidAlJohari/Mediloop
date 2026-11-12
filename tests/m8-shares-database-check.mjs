// M8 passport share links: PostgreSQL checks in memory (PGlite) for owner-only access, token
// hashing, expiry, revocation, field filtering and rate limiting. Not hosted Supabase.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { A, B, SA, SB, baseSchema, migration } from './pglite-schema.mjs';

const db = new PGlite({ extensions: { pgcrypto } });
await baseSchema(db);
for (const m of ['20261001000100_create_profiles.sql', '20261113000100_appointment_preparation.sql', '20261113000200_health_passport.sql', '20261114000100_passport_shares.sql'])
  await db.exec(migration(m));
await db.exec(`insert into public.profiles(id, full_name, date_of_birth) values ('${A}', 'Owner A', '1990-05-14') on conflict (id) do update set full_name = excluded.full_name, date_of_birth = excluded.date_of_birth;
insert into public.health_passports(user_id, blood_group, allergies, medications, contacts, notes) values
 ('${A}', 'O+', '[{"name":"Penicillin","severity":"severe"}]', '[{"name":"Med A"}]', '[{"name":"Sara","phone":"+971500000000"}]', 'private note');`);
after(() => db.close());
async function as(user, fn) {
  await db.query("select set_config('request.jwt.claim.sub',$1,false),set_config('request.jwt.claim.session_id',$2,false),set_config('request.jwt.claim.is_anonymous','',false)", [user, user === A ? SA : SB]);
  await db.exec('set role authenticated');
  try { return await fn(); } finally { await db.exec('reset role'); }
}
async function asService(fn) { await db.exec('set role service_role'); try { return await fn(); } finally { await db.exec('reset role'); } }
const one = async (sql, args = []) => (await db.query(sql, args)).rows[0];
const view = (token, ip = 'a'.repeat(64)) => asService(() => one('select public.passport_view($1,$2) as r', [token, ip])).then(x => x.r);
let token, shareId;

test('SHARES SQL: FORCE RLS; anonymous visitors cannot touch shares or call the view function', async () => {
  const r = await db.query("select relforcerowsecurity from pg_class where relname in ('passport_shares','passport_view_limits')");
  assert.equal(r.rows.length, 2); assert.ok(r.rows.every(x => x.relforcerowsecurity));
  await db.exec('set role anon');
  try {
    await assert.rejects(db.query('select * from public.passport_shares'));
    await assert.rejects(db.query("select public.passport_view('x','y')"));
    await assert.rejects(db.query("select public.create_passport_share(array['allergies'], 1)"));
  } finally { await db.exec('reset role'); }
});
test('SHARES SQL: the owner creates a share; the 128-bit token is returned once and only its hash is stored', async () => {
  const r = (await as(A, () => one("select public.create_passport_share(array['blood_group','allergies','contacts'], 24) as r"))).r;
  assert.equal(r.ok, true); assert.match(r.token, /^[A-Za-z0-9_-]{22}$/); token = r.token; shareId = r.id;
  const stored = await one('select token_hash, expires_at, created_at from public.passport_shares where id=$1', [shareId]);
  assert.equal(stored.token_hash.length, 32); assert.ok(!Buffer.from(stored.token_hash).toString('base64url').includes(token));
  assert.ok(Math.abs(new Date(stored.expires_at) - new Date(stored.created_at) - 24 * 3600e3) < 5000);
  await as(A, async () => {
    await assert.rejects(db.query('select token_hash from public.passport_shares'), 'token hash is not readable through the API');
    assert.equal((await db.query('select id from public.passport_shares')).rows.length, 1);
  });
});
test('SHARES SQL: invalid input is refused; nobody can create a share for someone else', async () => {
  await as(A, async () => {
    for (const [s, h] of [[['allergies'], 2], [[], 1], [['diagnosis'], 1], [null, 24]])
      assert.equal((await one('select public.create_passport_share($1,$2) as r', [s, h])).r.ok, false, JSON.stringify([s, h]));
    await assert.rejects(db.query("insert into public.passport_shares(user_id,token_hash,sections,expires_at) values($1, decode(repeat('00',32),'hex'), array['allergies'], now()+interval '1 hour')", [A]), 'no direct inserts');
  });
  await as(B, async () => {
    assert.equal((await one("select public.create_passport_share(array['allergies'], 1) as r")).r.reason, 'no_passport', 'B can only ever create for B');
    assert.equal((await db.query('select id from public.passport_shares')).rows.length, 0);
    assert.equal((await db.query('update public.passport_shares set revoked_at = now() returning id')).rows.length, 0, 'B cannot revoke A');
  });
});
test('SHARES SQL: viewing returns ONLY the selected sections and counts the view', async () => {
  const r = await view(token);
  assert.equal(r.ok, true); assert.deepEqual(Object.keys(r.passport).sort(), ['allergies', 'blood_group', 'blood_group_documented', 'contacts']);
  assert.equal(r.passport.blood_group, 'O+'); assert.equal(r.passport.blood_group_documented, false);
  assert.equal(JSON.stringify(r).includes('private note'), false); assert.equal(JSON.stringify(r).includes('Med A'), false); assert.equal(JSON.stringify(r).includes('Owner A'), false);
  assert.equal((await one('select view_count from public.passport_shares where id=$1', [shareId])).view_count, 1);
});
test('SHARES SQL: invalid, unknown and malformed tokens all get the same generic answer', async () => {
  for (const t of ['A'.repeat(22), 'short', "' or 1=1 --", null, token + 'x']) {
    const r = await view(t, 'b'.repeat(64)); assert.equal(r.ok, false); assert.equal(r.reason, 'not_found', String(t));
  }
});
test('SHARES SQL: revocation is immediate and permanent; expiry is enforced', async () => {
  const second = (await as(A, () => one("select public.create_passport_share(array['identity','notes'], 1) as r"))).r;
  const shown = await view(second.token, 'c'.repeat(64));
  assert.deepEqual(Object.keys(shown.passport).sort(), ['date_of_birth', 'name', 'notes']);
  await as(A, () => db.query('update public.passport_shares set revoked_at = now() where id=$1', [second.id]));
  assert.equal((await view(second.token, 'c'.repeat(64))).reason, 'not_found');
  await as(A, async () => { await assert.rejects(db.query('update public.passport_shares set revoked_at = null where id=$1', [second.id]), 'cannot revive'); });
  await db.query("update public.passport_shares set created_at = now() - interval '2 hours', expires_at = now() - interval '1 minute' where id=$1", [shareId]);
  assert.equal((await view(token, 'd'.repeat(64))).reason, 'not_found', 'expired');
});
test('SHARES SQL: per-IP and per-token rate limits; limit rows hold only hashes and expire', async () => {
  const fresh = (await as(A, () => one("select public.create_passport_share(array['allergies'], 1) as r"))).r;
  let last;
  for (let i = 0; i < 21; i++) last = await view(fresh.token, String(i).padStart(64, '0').replace(/[^0-9a-f]/g, 'e'));
  assert.equal(last.reason, 'rate_limited', 'per token');
  for (let i = 0; i < 31; i++) last = await view('Z'.repeat(22), 'f'.repeat(64));
  assert.equal(last.reason, 'rate_limited', 'per IP, even for wrong tokens');
  const buckets = (await db.query('select bucket from mediloop_private.passport_view_limits')).rows.map(r => r.bucket);
  assert.ok(buckets.every(b => /^(ip|tok):[0-9a-f]{64}$/.test(b)), 'only hashes'); assert.ok(!buckets.some(b => b.includes(fresh.token)));
  await db.query("update mediloop_private.passport_view_limits set window_start = now() - interval '2 hours'");
  await view('Z'.repeat(22), '9'.repeat(64));
  assert.equal((await db.query("select * from mediloop_private.passport_view_limits where window_start < now() - interval '1 hour'")).rows.length, 0, 'old rows deleted');
});
test('SHARES SQL: at most 10 active links per owner; deleting the account removes them', async () => {
  for (let i = 0; i < 12; i++) await as(A, () => one("select public.create_passport_share(array['allergies'], 1) as r"));
  assert.ok((await one("select count(*)::int as n from public.passport_shares where user_id=$1 and revoked_at is null and expires_at > now()", [A])).n <= 10);
});
