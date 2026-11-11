// PostgreSQL (PGlite, in memory) checks for the Medi AI daily caps migration.
// Minimal auth stubs model JWT claims; this does NOT test hosted Supabase or the Edge Function.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
const db = new PGlite();
const A = '11111111-1111-4111-8111-111111111111', B = '22222222-2222-4222-8222-222222222222';
await db.exec(`create role anon; create role authenticated; create role service_role; create schema auth;
create table auth.users(id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
create function auth.jwt() returns jsonb language sql stable as $$select jsonb_build_object('is_anonymous',nullif(current_setting('request.jwt.claim.is_anonymous',true),''))$$;
grant usage on schema auth to anon, authenticated, service_role; grant execute on function auth.uid(), auth.jwt() to anon, authenticated, service_role;
grant usage on schema public to anon, authenticated, service_role;
-- Prerequisite from 20261003000200_community_vault_appointments.sql.
create schema mediloop_private; revoke all on schema mediloop_private from public, anon, authenticated;
insert into auth.users values('${A}'),('${B}');`);
await db.exec(readFileSync(new URL('../supabase/migrations/20261112000100_medi_ai_daily_caps.sql', import.meta.url), 'utf8'));
after(() => db.close());
async function as(role, user, fn, anonymous = '') {
  await db.query("select set_config('request.jwt.claim.sub',$1,false), set_config('request.jwt.claim.is_anonymous',$2,false)", [user ?? '', anonymous]);
  await db.exec(`set role ${role}`);
  try { return await fn(); } finally { await db.exec('reset role'); }
}
const consume = () => db.query('select public.consume_ai_request() as r').then(x => x.rows[0].r);
const reset = () => db.exec('delete from mediloop_private.ai_usage_daily; delete from mediloop_private.ai_usage_global_daily;');

test('QUOTA: 30 requests per user per UAE day, then a clear user_limit result', async () => {
  await reset();
  await as('authenticated', A, async () => {
    for (let i = 1; i <= 30; i++) { const r = await consume(); assert.equal(r.allowed, true); assert.equal(r.user_used, i); assert.equal(r.user_limit, 30); }
    const r = await consume(); assert.equal(r.allowed, false); assert.equal(r.reason, 'user_limit'); assert.equal(r.user_used, 30);
  });
  const day = (await db.query("select (now() at time zone 'Asia/Dubai')::date::text as d")).rows[0].d;
  const row = (await db.query('select day::text as day, request_count from mediloop_private.ai_usage_daily where user_id=$1', [A])).rows[0];
  assert.equal(row.day, day); assert.equal(row.request_count, 30);
  await as('authenticated', B, async () => assert.equal((await consume()).allowed, true));
});
test('QUOTA: 1000 requests per day for the whole service', async () => {
  await reset();
  await db.query("insert into mediloop_private.ai_usage_global_daily(day, request_count) values (mediloop_private.ai_day(), 999)");
  await as('authenticated', A, async () => assert.equal((await consume()).allowed, true));
  await as('authenticated', B, async () => { const r = await consume(); assert.equal(r.allowed, false); assert.equal(r.reason, 'global_limit'); });
  // A refused request is not counted for the user.
  assert.equal((await db.query('select request_count from mediloop_private.ai_usage_daily where user_id=$1', [B])).rows[0].request_count, 0);
});
test('QUOTA: anonymous and signed-out callers are refused without counting', async () => {
  await reset();
  await as('authenticated', A, async () => assert.equal((await consume()).reason, 'unauthenticated'), 'true');
  await as('authenticated', null, async () => assert.equal((await consume()).reason, 'unauthenticated'));
  await as('anon', null, async () => await assert.rejects(consume()));
  assert.equal((await db.query('select * from mediloop_private.ai_usage_daily')).rows.length, 0);
});
test('QUOTA: clients cannot read, change or reset counters, or call release', async () => {
  await reset();
  await as('authenticated', A, async () => {
    await consume();
    await assert.rejects(db.query('select * from mediloop_private.ai_usage_daily'));
    await assert.rejects(db.query('delete from mediloop_private.ai_usage_daily'));
    await assert.rejects(db.query('update mediloop_private.ai_usage_global_daily set request_count = 0'));
    await assert.rejects(db.query('select public.release_ai_request($1, mediloop_private.ai_day())', [A]));
    await assert.rejects(db.query('select public.release_ai_request($1, current_date)', [A]));
  });
  assert.equal((await db.query('select request_count from mediloop_private.ai_usage_daily where user_id=$1', [A])).rows[0].request_count, 1);
});
test('QUOTA: server release refunds once for the reserved day and never goes negative', async () => {
  await reset();
  await as('authenticated', A, async () => { await consume(); await consume(); });
  const day = (await db.query('select mediloop_private.ai_day()::text as d')).rows[0].d;
  const release = () => as('service_role', null, async () => (await db.query('select public.release_ai_request($1, $2::date) as ok', [A, day])).rows[0].ok);
  assert.equal(await release(), true); assert.equal(await release(), true); assert.equal(await release(), false);
  const counts = (await db.query('select (select request_count from mediloop_private.ai_usage_daily where user_id=$1) u, (select request_count from mediloop_private.ai_usage_global_daily) g', [A])).rows[0];
  assert.deepEqual([counts.u, counts.g], [0, 0]);
  assert.equal(await as('service_role', null, async () => (await db.query("select public.release_ai_request($1, '2000-01-01') as ok", [A])).rows[0].ok), false);
  assert.equal(await as('service_role', null, async () => (await db.query('select public.release_ai_request(null, null) as ok')).rows[0].ok), false);
});
test('QUOTA: deleting a user removes their counters; limits are server constants', async () => {
  await reset();
  await as('authenticated', B, () => consume());
  await db.query('delete from auth.users where id=$1', [B]);
  assert.equal((await db.query('select * from mediloop_private.ai_usage_daily where user_id=$1', [B])).rows.length, 0);
  const sql = readFileSync(new URL('../supabase/migrations/20261112000100_medi_ai_daily_caps.sql', import.meta.url), 'utf8');
  assert.match(sql, /consume_ai_request\(\) returns jsonb/); assert.doesNotMatch(sql, /consume_ai_request\(p_|drop |truncate /i);
  assert.match(sql, /time zone 'Asia\/Dubai'/);
});
