// M7 Health Passport: PostgreSQL engine checks in memory (PGlite): RLS, ownership, validation.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { A, B, SA, SB, baseSchema, migration } from './pglite-schema.mjs';

const db = new PGlite({ extensions: { pgcrypto } });
const DOC_A = 'da000000-0000-4000-8000-00000000000a', DOC_B = 'db000000-0000-4000-8000-00000000000b';
await baseSchema(db);
await db.exec(migration('20261113000100_appointment_preparation.sql'));
await db.exec(migration('20261113000200_health_passport.sql'));
await db.exec(`insert into public.medical_documents(id,user_id,title,category,mime_type,size_bytes,object_path,upload_status) values
 ('${DOC_A}','${A}','A blood group card','Lab Results','application/pdf',5,'${A}/${DOC_A}/original.pdf','ready'),
 ('${DOC_B}','${B}','B lab result','Lab Results','application/pdf',5,'${B}/${DOC_B}/original.pdf','ready');`);
after(() => db.close());
async function as(user, fn) {
  await db.query("select set_config('request.jwt.claim.sub',$1,false),set_config('request.jwt.claim.session_id',$2,false),set_config('request.jwt.claim.is_anonymous','',false)", [user, user === A ? SA : SB]);
  await db.exec('set role authenticated');
  try { return await fn(); } finally { await db.exec('reset role'); }
}
const rows = async (sql, args = []) => (await db.query(sql, args)).rows;
const insert = (user, fields) => db.query(`insert into public.health_passports(user_id,${Object.keys(fields).join(',')}) values($1,${Object.keys(fields).map((_, i) => '$' + (i + 2)).join(',')})`,
  [user, ...Object.values(fields).map(v => typeof v === 'object' ? JSON.stringify(v) : v)]);

test('PASSPORT SQL: both tables force RLS and anonymous visitors are denied', async () => {
  const r = await rows("select relrowsecurity,relforcerowsecurity from pg_class where relname in ('health_passports','passport_documents')");
  assert.equal(r.length, 2); assert.ok(r.every(x => x.relrowsecurity && x.relforcerowsecurity));
  await db.exec('set role anon');
  try { await assert.rejects(db.query('select * from public.health_passports')); await assert.rejects(db.query('select * from public.passport_documents')); }
  finally { await db.exec('reset role'); }
});
test('PASSPORT SQL: the owner saves a full passport; the validator runs for a normal signed-in user', async () => {
  await as(A, async () => {
    await insert(A, { blood_group: 'O+', notes: 'SAMPLE',
      allergies: [{ name: 'Penicillin', reaction: 'Rash', severity: 'severe' }], medications: [{ name: 'Example', dose: '5 mg', how_often: 'Daily' }],
      conditions: [{ name: 'Asthma', note: 'Since childhood' }], contacts: [{ name: 'Sara', relation: 'Sister', phone: '+971 50 000 0000' }] });
    const p = (await rows('select * from public.health_passports'))[0];
    assert.equal(p.blood_group, 'O+'); assert.equal(p.allergies[0].severity, 'severe');
    await db.query("update public.health_passports set notes='Updated' where user_id=$1", [A]);
  });
});
test('PASSPORT SQL: another user cannot read, change or delete it, nor create one for someone else', async () => {
  await as(B, async () => {
    assert.equal((await rows('select * from public.health_passports')).length, 0);
    assert.equal((await rows("update public.health_passports set notes='x' returning user_id")).length, 0);
    assert.equal((await rows('delete from public.health_passports returning user_id')).length, 0);
    await assert.rejects(insert(A, { notes: 'spoof' }));
  });
});
test('PASSPORT SQL: list entries are validated (shape, required name, lengths, severity, phone, size)', async () => {
  await as(B, async () => {
    const bad = [
      { allergies: [{ name: '' }] }, { allergies: [{ name: 'X', severity: 'deadly' }] }, { allergies: [{ name: 'X', extra: 'y' }] },
      { allergies: { name: 'not an array' } }, { medications: [{ name: 'x'.repeat(121) }] }, { conditions: ['just a string'] },
      { contacts: [{ name: 'Sara', phone: 'call me' }] }, { contacts: [{ name: 'Sara' }] }, { contacts: [{ name: 'Sara', phone: 123456789 }] },
      { medications: Array.from({ length: 31 }, () => ({ name: 'x' })) }, { blood_group: 'Z+' }, { notes: 'x'.repeat(2001) },
    ];
    for (const fields of bad) await assert.rejects(insert(B, fields), JSON.stringify(fields).slice(0, 60));
    await insert(B, { allergies: [{ name: 'Peanuts' }], contacts: [{ name: 'Omar', relation: '', phone: '0501234567' }] });
  });
});
test('PASSPORT SQL: supporting documents must be the user\'s own Vault documents', async () => {
  await as(B, async () => {
    await assert.rejects(db.query("insert into public.passport_documents(user_id,document_id,supports) values($1,$2,'blood_group')", [B, DOC_A]), 'B links A document');
    await db.query("insert into public.passport_documents(user_id,document_id,supports) values($1,$2,'general')", [B, DOC_B]);
  });
  await as(A, async () => {
    await db.query("insert into public.passport_documents(user_id,document_id,supports) values($1,$2,'blood_group')", [A, DOC_A]);
    await assert.rejects(db.query("insert into public.passport_documents(user_id,document_id,supports) values($1,$2,'blood_group')", [A, DOC_A]), 'duplicate');
    await assert.rejects(db.query("insert into public.passport_documents(user_id,document_id,supports) values($1,$2,'diagnosis')", [A, DOC_A]), 'unknown purpose');
    assert.equal((await rows('select * from public.passport_documents')).length, 1, 'sees only own links');
    await assert.rejects(db.query('update public.passport_documents set document_id=$1', [DOC_B]), 'links are not updatable');
  });
});
test('PASSPORT SQL: ownership cannot be rewritten and the validator is not callable by users', async () => {
  await as(A, async () => {
    await assert.rejects(db.query('update public.health_passports set user_id=$1', [B]));
    await assert.rejects(db.query("select mediloop_private.passport_list_ok('[]'::jsonb,'allergies')"));
  });
});
test('PASSPORT SQL: the owner can delete their passport; other users\' data is untouched', async () => {
  await as(B, async () => { assert.equal((await rows('delete from public.health_passports returning user_id')).length, 1);
    assert.equal((await rows('delete from public.passport_documents returning id')).length, 1); });
  assert.equal((await rows('select * from public.health_passports where user_id=$1', [A])).length, 1);
  assert.equal((await rows('select * from public.passport_documents where user_id=$1', [A])).length, 1);
});
