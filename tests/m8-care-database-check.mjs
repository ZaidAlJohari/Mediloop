// M8 Care Circle: PostgreSQL checks in memory (PGlite): invites, scopes, revocation, leaks.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { A, B, SA, SB, baseSchema, migration } from './pglite-schema.mjs';

const C = '33333333-3333-4333-8333-333333333333', SC = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const db = new PGlite({ extensions: { pgcrypto } });
await baseSchema(db);
for (const m of ['20261001000100_create_profiles.sql', '20261113000100_appointment_preparation.sql', '20261113000200_health_passport.sql', '20261114000100_passport_shares.sql', '20261114000200_care_circle.sql'])
  await db.exec(migration(m));
await db.exec(`insert into auth.users(id, email) values ('${C}', 'outsider@example.com'); update auth.users set email = 'owner.a@example.com' where id = '${A}'; update auth.users set email = 'member.b@gmail.com' where id = '${B}'; insert into auth.sessions(id,user_id) values ('${SC}','${C}');
insert into public.profiles(id, full_name) values ('${A}','Owner A'),('${B}','Member B'),('${C}','Outsider C') on conflict (id) do update set full_name = excluded.full_name;
insert into public.appointments(id,user_id,provider,specialty,facility,starts_at,notes,address,phone) values
 ('a0000000-0000-4000-8000-00000000000a','${A}','Dr Future','GP','Clinic','2099-01-01','SECRET NOTE','SECRET ADDRESS','+971500000001'),
 ('a0000000-0000-4000-8000-0000000000a2','${A}','Dr Past','GP','Clinic','2000-01-01','','','');
insert into public.appointment_questions(appointment_id,user_id,position,body) values ('a0000000-0000-4000-8000-00000000000a','${A}',0,'SECRET QUESTION');
insert into public.health_passports(user_id, blood_group, allergies, notes) values ('${A}','A+','[{"name":"Peanuts"}]','SECRET PASSPORT NOTE');`);
after(() => db.close());
const sessions = { [A]: SA, [B]: SB, [C]: SC };
async function as(user, fn) {
  await db.query("select set_config('request.jwt.claim.sub',$1,false),set_config('request.jwt.claim.session_id',$2,false),set_config('request.jwt.claim.is_anonymous','',false)", [user, sessions[user]]);
  await db.exec('set role authenticated');
  try { return await fn(); } finally { await db.exec('reset role'); }
}
const q = async (sql, args = []) => (await db.query(sql, args)).rows;
const one = async (sql, args = []) => (await q(sql, args))[0];
let code, membership;

test('CARE SQL: FORCE RLS, no direct writes, anonymous denied', async () => {
  const r = await q("select relforcerowsecurity from pg_class where relname in ('care_invites','care_members')");
  assert.equal(r.length, 2); assert.ok(r.every(x => x.relforcerowsecurity));
  await as(A, async () => {
    await assert.rejects(db.query("insert into public.care_members(owner_id, member_id, scopes) values ($1,$2,array['passport'])", [A, B]));
    await assert.rejects(db.query('select code_hash from public.care_invites'));
  });
  await db.exec('set role anon');
  try { await assert.rejects(db.query('select public.care_shared_with_me()')); await assert.rejects(db.query('select * from public.care_members')); }
  finally { await db.exec('reset role'); }
});
test('CARE SQL: an invite is single-use, expires, and cannot be accepted by its owner', async () => {
  const inv = (await as(A, () => one('select public.create_care_invite(24) as r'))).r;
  assert.equal(inv.ok, true); code = inv.code;
  assert.equal((await as(A, () => one('select public.accept_care_invite($1) as r', [code]))).r.reason, 'own_invite');
  const ok = (await as(B, () => one('select public.accept_care_invite($1) as r', [code]))).r;
  assert.equal(ok.ok, true); assert.equal(ok.owner_name, 'Owner A');
  assert.equal((await as(C, () => one('select public.accept_care_invite($1) as r', [code]))).r.reason, 'invalid', 'reused');
  for (const bad of ['x', 'A'.repeat(22), null]) assert.equal((await as(C, () => one('select public.accept_care_invite($1) as r', [bad]))).r.reason, 'invalid');
  const late = (await as(A, () => one('select public.create_care_invite(24) as r'))).r;
  await db.query("update public.care_invites set created_at = now() - interval '2 days', expires_at = now() - interval '1 minute' where used_at is null");
  assert.equal((await as(C, () => one('select public.accept_care_invite($1) as r', [late.code]))).r.reason, 'invalid', 'expired');
  membership = (await as(A, () => one('select id from public.care_my_members()'))).id;
});
test('CARE SQL: a new member sees nothing until the owner grants a scope', async () => {
  await as(B, async () => {
    assert.deepEqual((await one('select scopes from public.care_shared_with_me()')).scopes, []);
    assert.equal((await q('select * from public.care_upcoming_appointments($1)', [A])).length, 0);
    assert.equal((await one('select public.care_passport($1) as p', [A])).p, null);
  });
});
test('CARE SQL: the owner sees name + masked email and must confirm identity before any scope is enabled', async () => {
  const row = await as(A, () => one('select * from public.care_my_members()'));
  assert.equal(row.member_name, 'Member B'); assert.equal(row.member_email_masked, 'm***@gmail.com'); assert.equal(row.identity_confirmed, false);
  assert.ok(!JSON.stringify(row).includes('member.b@'), 'the full address is never returned');
  assert.equal((await as(A, () => one("select public.set_care_scopes($1, array['appointments']) as ok", [membership]))).ok, false, 'blocked before confirmation');
  assert.equal((await as(A, () => one("select public.set_care_scopes($1, '{}') as ok", [membership]))).ok, true, 'clearing is always allowed');
  assert.equal((await as(B, () => one('select public.confirm_care_member($1) as ok', [membership]))).ok, false, 'only the owner can confirm');
  assert.equal((await as(C, () => one('select public.confirm_care_member($1) as ok', [membership]))).ok, false);
  const shared = await as(B, () => one('select * from public.care_shared_with_me()'));
  assert.ok(!Object.keys(shared).some(k => /email/.test(k)) && !JSON.stringify(shared).includes('owner.a@'), 'members never see the owner email');
  assert.equal((await as(A, () => one('select public.confirm_care_member($1) as ok', [membership]))).ok, true);
  assert.equal((await as(A, () => one('select identity_confirmed from public.care_my_members()'))).identity_confirmed, true);
  const masks = await q("select mediloop_private.mask_email(e) as m from unnest(array['a@b.co', 'x', null, '@nouser.com']::text[]) e");
  assert.deepEqual(masks.map(x => x.m), ['a***@b.co', null, null, null]);
});
test('CARE SQL: scopes are enforced per view, with a minimal set of fields', async () => {
  assert.equal((await as(A, () => one("select public.set_care_scopes($1, array['appointments']) as ok", [membership]))).ok, true);
  await as(B, async () => {
    const appts = await q('select * from public.care_upcoming_appointments($1)', [A]);
    assert.deepEqual(appts.map(a => a.provider), ['Dr Future'], 'upcoming only');
    assert.deepEqual(Object.keys(appts[0]).sort(), ['facility', 'provider', 'specialty', 'starts_at']);
    assert.ok(!JSON.stringify(appts).includes('SECRET'), 'no notes, address, phone or prep');
    assert.equal((await one('select public.care_passport($1) as p', [A])).p, null, 'passport not granted');
  });
  await as(A, () => db.query("select public.set_care_scopes($1, array['appointments','passport'])", [membership]));
  await as(B, async () => {
    const p = (await one('select public.care_passport($1) as p', [A])).p;
    assert.equal(p.blood_group, 'A+'); assert.ok(!JSON.stringify(p).includes('SECRET PASSPORT NOTE'), 'passport notes are never shared');
  });
});
test('CARE SQL: no leaks through tables, joins or other people; members cannot impersonate owners', async () => {
  await as(B, async () => {
    for (const t of ['appointments', 'health_passports', 'appointment_questions', 'appointment_prep', 'profiles'])
      assert.equal((await q(`select * from public.${t} where ${t === 'profiles' ? 'id' : 'user_id'} = $1`, [A])).length, 0, t);
    assert.equal((await one("select public.set_care_scopes($1, array['passport']) as ok", [membership])).ok, false, 'member cannot change scopes');
    assert.equal((await one('select public.revoke_care_member($1) as ok', [membership])).ok, false);
    assert.equal((await q('select * from public.care_my_members()')).length, 0, 'B owns no circle');
    assert.equal((await q('select * from public.care_upcoming_appointments($1)', [C])).length, 0);
  });
  await as(C, async () => {
    assert.equal((await q('select * from public.care_upcoming_appointments($1)', [A])).length, 0, 'outsider sees nothing');
    assert.equal((await one('select public.care_passport($1) as p', [A])).p, null);
    assert.equal((await q('select * from public.care_members')).length, 0, 'outsider cannot see the circle');
    assert.equal((await one("select public.set_care_scopes($1, array['passport']) as ok", [membership])).ok, false);
  });
  assert.equal((await as(A, () => one("select public.set_care_scopes($1, array['vault']) as ok", [membership]))).ok, false, 'unknown scope');
});
test('CARE SQL: revocation is immediate; a member can leave; rejoining starts with no access', async () => {
  assert.equal((await as(A, () => one('select public.revoke_care_member($1) as ok', [membership]))).ok, true);
  await as(B, async () => {
    assert.equal((await q('select * from public.care_upcoming_appointments($1)', [A])).length, 0);
    assert.equal((await one('select public.care_passport($1) as p', [A])).p, null);
    assert.equal((await q('select * from public.care_shared_with_me()')).length, 0);
  });
  const again = (await as(A, () => one('select public.create_care_invite(168) as r'))).r;
  await as(B, () => db.query('select public.accept_care_invite($1)', [again.code]));
  assert.deepEqual((await as(B, () => one('select scopes from public.care_shared_with_me()'))).scopes, [], 'no access after rejoining');
  assert.equal((await as(A, () => one('select identity_confirmed from public.care_my_members()'))).identity_confirmed, false, 'identity must be confirmed again');
  assert.equal((await as(A, () => one("select public.set_care_scopes($1, array['passport']) as ok", [membership]))).ok, false);
  await as(A, () => db.query('select public.confirm_care_member($1)', [membership]));
  await as(A, () => db.query("select public.set_care_scopes($1, array['passport'])", [membership]));
  assert.equal((await as(B, () => one('select public.leave_care_circle($1) as ok', [membership]))).ok, true);
  assert.equal((await as(B, () => one('select public.care_passport($1) as p', [A]))).p, null, 'left');
  assert.equal((await as(A, () => q('select * from public.care_my_members()'))).length, 0);
});
