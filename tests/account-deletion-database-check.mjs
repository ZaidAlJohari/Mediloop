// Account deletion: PostgreSQL checks in memory (PGlite) with every migration applied.
// 1. reserve_account_deletion: caller-only, 3 attempts per hour, anon/anonymous refused.
// 2. Deleting an auth user (what the delete-account function does last) leaves NO row that
//    belongs to them, in any table, and touches nobody else's data.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { A, B, SA, SB, baseSchema, migration } from './pglite-schema.mjs';

const db = new PGlite({ extensions: { pgcrypto } });
await baseSchema(db);
const already = new Set(['20261003000200_community_vault_appointments.sql', '20261112000100_medi_ai_daily_caps.sql']);
const all = readdirSync(new URL('../supabase/migrations/', import.meta.url)).filter(f => f.endsWith('.sql')).sort();
for (const m of all) if (!already.has(m)) await db.exec(migration(m));
after(() => db.close());
const sessions = { [A]: SA, [B]: SB };
async function as(user, fn, anonymous = '') {
  await db.query("select set_config('request.jwt.claim.sub',$1,false),set_config('request.jwt.claim.session_id',$2,false),set_config('request.jwt.claim.is_anonymous',$3,false)", [user ?? '', user ? sessions[user] : '', anonymous]);
  await db.exec('set role authenticated');
  try { return await fn(); } finally { await db.exec('reset role'); }
}
const one = async (sql, args = []) => (await db.query(sql, args)).rows[0];
const reserve = () => one('select public.reserve_account_deletion() as r').then(x => x.r);

test('DELETE SQL: the rate limit is per caller, 3 per hour, and refuses anonymous or missing callers', async () => {
  for (let i = 0; i < 3; i++) assert.equal((await as(A, reserve)).allowed, true, 'attempt ' + (i + 1));
  assert.deepEqual(await as(A, reserve), { allowed: false, reason: 'rate_limited' });
  assert.equal((await as(B, reserve)).allowed, true, 'other users are not affected');
  await db.query("update mediloop_private.account_deletion_attempts set window_start = now() - interval '61 minutes' where user_id = $1", [A]);
  assert.equal((await as(A, reserve)).allowed, true, 'a new window after an hour');
  assert.deepEqual(await as(null, reserve), { allowed: false, reason: 'unauthenticated' });
  assert.deepEqual(await as(A, reserve, 'true'), { allowed: false, reason: 'unauthenticated' }, 'anonymous sign-in');
  await as(A, () => assert.rejects(db.query('select * from mediloop_private.account_deletion_attempts')));
  await db.exec('set role anon');
  try { await assert.rejects(db.query('select public.reserve_account_deletion()')); } finally { await db.exec('reset role'); }
  assert.equal((await one("select relforcerowsecurity f from pg_class where relname = 'account_deletion_attempts'")).f, true);
});

test('DELETE SQL: every foreign key to auth.users cascades (only care_invites.used_by is set to null)', async () => {
  const { rows } = await db.query(`select c.conrelid::regclass::text as tbl, a.attname as col, c.confdeltype as rule
    from pg_constraint c join pg_attribute a on a.attrelid = c.conrelid and a.attnum = any(c.conkey)
    where c.contype = 'f' and c.confrelid = 'auth.users'::regclass order by 1, 2`);
  assert.ok(rows.length >= 18, 'found the user-owned tables: ' + rows.length);
  const notCascade = rows.filter(r => r.rule !== 'c').map(r => `${r.tbl}.${r.col}:${r.rule}`);
  assert.deepEqual(notCascade, ['care_invites.used_by:n']);
});

test('DELETE SQL: deleting the auth user removes everything they own and nothing of anyone else', async () => {
  const doc = 'd0000000-0000-4000-8000-00000000000d', docB = 'd0000000-0000-4000-8000-0000000000db', appt = 'a0000000-0000-4000-8000-00000000000a';
  for (const [u, d] of [[A, doc], [B, docB]]) await db.exec(`
    insert into public.profiles(id, full_name) values ('${u}', 'User') on conflict (id) do nothing;
    insert into public.health_measurements(user_id, metric_type, value, unit, recorded_at) values ('${u}', 'resting_heart_rate', 70, 'bpm', now());
    insert into public.ai_conversations(id, user_id) values (gen_random_uuid(), '${u}');
    insert into public.ai_messages(conversation_id, role, content) select id, 'user', 'hello' from public.ai_conversations where user_id = '${u}';
    insert into public.medical_documents(id, user_id, title, category, mime_type, size_bytes, object_path) values ('${d}', '${u}', 'Lab', 'Other', 'application/pdf', 10, '${u}/${d}/original.pdf');
    insert into public.health_passports(user_id, blood_group) values ('${u}', 'A+');
    insert into public.passport_documents(user_id, document_id, supports) values ('${u}', '${d}', 'blood_group');`);
  await db.exec(`insert into public.appointments(id, user_id, provider, starts_at) values ('${appt}', '${A}', 'Dr A', now() + interval '1 day');
    insert into public.appointment_questions(appointment_id, user_id, position, body) values ('${appt}', '${A}', 0, 'Q');`);
  await as(A, () => db.query("select public.create_passport_share(array['allergies'], 24)"));
  const inv = (await as(B, () => one('select public.create_care_invite(24) as r'))).r;
  await as(A, () => db.query('select public.accept_care_invite($1)', [inv.code]));
  const invA = (await as(A, () => one('select public.create_care_invite(24) as r'))).r;
  await as(B, () => db.query('select public.accept_care_invite($1)', [invA.code]));

  const { rows: fks } = await db.query(`select c.conrelid::regclass::text as tbl, a.attname as col
    from pg_constraint c join pg_attribute a on a.attrelid = c.conrelid and a.attnum = any(c.conkey)
    where c.contype = 'f' and c.confrelid = 'auth.users'::regclass`);
  const owned = async u => {
    const counts = {};
    for (const { tbl, col } of fks) { const n = Number((await one(`select count(*) n from ${tbl} where ${col} = $1`, [u])).n); if (n) counts[`${tbl}.${col}`] = n; }
    return counts;
  };
  const before = await owned(A), otherBefore = await owned(B);
  for (const t of ['profiles.id', 'health_measurements.user_id', 'ai_conversations.user_id', 'medical_documents.user_id', 'health_passports.user_id',
    'passport_shares.user_id', 'care_members.member_id', 'care_members.owner_id', 'appointments.user_id', 'mediloop_private.account_deletion_attempts.user_id'])
    assert.ok(before[t] > 0, 'test data present in ' + t);
  const messagesB = Number((await one("select count(*) n from public.ai_messages m join public.ai_conversations c on c.id = m.conversation_id where c.user_id = $1", [B])).n);

  // The Vault guard blocks the cascade until the reviewed purge procedure has run (as the function does).
  await assert.rejects(db.query('delete from auth.users where id = $1', [A]), /Vault ownership cleanup required/);
  await as(A, () => assert.rejects(db.query('select public.account_deletion_purge_vault_records($1)', [A])), 'clients cannot call the purge');
  await db.query('delete from public.medical_documents where id = $1', [doc]); // even with full privileges
  assert.equal((await one('select upload_status s from public.medical_documents where id = $1', [doc])).s, 'deleting', 'an ordinary delete is still a tombstone');
  await db.exec('set role service_role');
  try { assert.equal((await one('select public.account_deletion_purge_vault_records($1) as n', [A])).n, 1); } finally { await db.exec('reset role'); }
  assert.equal(Number((await one('select count(*) n from public.medical_documents where user_id = $1', [B])).n), 1, "only that user's Vault rows");
  assert.equal((await one("select current_setting('mediloop.vault_purge_user', true) as v")).v || '', '', 'the bypass flag does not outlive the call');
  await db.query('delete from auth.users where id = $1', [A]);

  assert.deepEqual(await owned(A), {}, 'nothing left for the deleted user');
  assert.equal(Number((await one('select count(*) n from public.ai_messages')).n), messagesB, "the user's messages went with their conversations");
  assert.equal(Number((await one('select count(*) n from public.appointment_questions where user_id = $1', [A])).n), 0);
  const otherAfter = await owned(B);
  // B's only Care Circle links were with A, so those go, and B's invite that A used keeps its row
  // with used_by set to null; everything else B owns is unchanged.
  const mine = o => Object.fromEntries(Object.entries(o).filter(([k]) => !k.startsWith('care_members') && k !== 'care_invites.used_by'));
  assert.deepEqual(mine(otherAfter), mine(otherBefore), "the other user's own data is untouched");
  assert.ok(Object.keys(mine(otherBefore)).length >= 6);
  assert.equal(Number((await one('select count(*) n from public.care_invites where owner_id = $1 and used_at is not null and used_by is null', [B])).n), 1, "B's used invite survives, anonymised");
  assert.equal(Number((await one('select count(*) n from public.care_members where owner_id = $1 or member_id = $1', [A])).n), 0, 'removed from Care Circles both ways');
});
