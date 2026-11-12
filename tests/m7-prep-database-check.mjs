// M7 Appointment Preparation: PostgreSQL engine checks in memory (PGlite) for RLS, ownership and
// cascade. Minimal auth/storage schemas model policy inputs; this is not hosted Supabase.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';

const db = new PGlite({ extensions: { pgcrypto } });
const A = '11111111-1111-4111-8111-111111111111', B = '22222222-2222-4222-8222-222222222222';
const SA = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', SB = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const APPT_A = 'a0000000-0000-4000-8000-00000000000a', APPT_A2 = 'a0000000-0000-4000-8000-0000000000a2', APPT_B = 'b0000000-0000-4000-8000-00000000000b';
const DOC_A = 'da000000-0000-4000-8000-00000000000a', DOC_B = 'db000000-0000-4000-8000-00000000000b';
const migration = name => readFileSync(new URL('../supabase/migrations/' + name, import.meta.url), 'utf8').replace(/^﻿/, '');
export async function baseSchema(pg) {
  await pg.exec(`create role anon;create role authenticated;create role service_role;create schema auth;create schema storage;create schema extensions;
create table auth.users(id uuid primary key);create table auth.sessions(id uuid primary key,user_id uuid,created_at timestamptz default now());
create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
create function auth.jwt() returns jsonb language sql stable as $$select jsonb_build_object('session_id',current_setting('request.jwt.claim.session_id',true),'is_anonymous',nullif(current_setting('request.jwt.claim.is_anonymous',true),''))$$;
grant usage on schema auth,storage to anon,authenticated;grant execute on function auth.uid(),auth.jwt() to anon,authenticated;
create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
create table storage.objects(id uuid primary key default gen_random_uuid(),bucket_id text,name text,metadata jsonb,unique(bucket_id,name));
alter table storage.buckets enable row level security;alter table storage.objects enable row level security;
insert into auth.users values('${A}'),('${B}');insert into auth.sessions(id,user_id) values('${SA}','${A}'),('${SB}','${B}');`);
  await pg.exec(migration('20261003000200_community_vault_appointments.sql'));
  await pg.exec(migration('20261112000100_medi_ai_daily_caps.sql'));
}
await baseSchema(db);
await db.exec(migration('20261113000100_appointment_preparation.sql'));
// Fixtures written by the superuser (outside RLS), as already-existing user data.
await db.exec(`insert into public.appointments(id,user_id,provider,starts_at) values
 ('${APPT_A}','${A}','A provider','2030-01-01'),('${APPT_A2}','${A}','A follow-up','2030-02-01'),('${APPT_B}','${B}','B provider','2030-01-01');
insert into public.medical_documents(id,user_id,title,category,mime_type,size_bytes,object_path,upload_status) values
 ('${DOC_A}','${A}','A lab result','Lab Results','application/pdf',5,'${A}/${DOC_A}/original.pdf','ready'),
 ('${DOC_B}','${B}','B lab result','Lab Results','application/pdf',5,'${B}/${DOC_B}/original.pdf','ready');`);
after(() => db.close());

async function as(user, fn, anonymousJwt = false) {
  await db.query("select set_config('request.jwt.claim.sub',$1,false),set_config('request.jwt.claim.session_id',$2,false),set_config('request.jwt.claim.is_anonymous',$3,false)",
    [user, user === A ? SA : SB, anonymousJwt ? 'true' : '']);
  await db.exec('set role authenticated');
  try { return await fn(); } finally { await db.exec('reset role'); }
}
const rows = async (sql, args = []) => (await db.query(sql, args)).rows;
const TABLES = ['appointment_prep', 'appointment_questions', 'appointment_bring_items'];

test('PREP SQL: all three tables force RLS and anonymous visitors are denied', async () => {
  const r = await rows("select relname,relrowsecurity,relforcerowsecurity from pg_class where relname = any($1)", [TABLES]);
  assert.equal(r.length, 3); assert.ok(r.every(x => x.relrowsecurity && x.relforcerowsecurity));
  await db.exec('set role anon');
  try { for (const t of TABLES) await assert.rejects(db.query(`select * from public.${t}`), t); } finally { await db.exec('reset role'); }
});
test('PREP SQL: the owner can write symptoms, questions and a free-text item for their own appointment', async () => {
  await as(A, async () => {
    await db.query("insert into public.appointment_prep(appointment_id,user_id,symptoms,symptom_onset) values($1,$2,array['Headache','Tiredness'],'Since Monday')", [APPT_A, A]);
    await db.query("insert into public.appointment_questions(appointment_id,user_id,position,body) values($1,$2,0,'How long will recovery take?'),($1,$2,1,'Any side effects to watch?')", [APPT_A, A]);
    await db.query("insert into public.appointment_bring_items(appointment_id,user_id,position,label) values($1,$2,0,'ID card')", [APPT_A, A]);
    assert.equal((await rows('select * from public.appointment_questions')).length, 2);
    await db.query("update public.appointment_bring_items set packed=true where appointment_id=$1", [APPT_A]);
  });
});
test('PREP SQL: another user sees nothing and cannot change or delete it', async () => {
  await as(B, async () => {
    for (const t of TABLES) assert.equal((await rows(`select * from public.${t}`)).length, 0, t);
    assert.equal((await rows("update public.appointment_questions set body='changed' returning id")).length, 0);
    assert.equal((await rows('delete from public.appointment_prep returning appointment_id')).length, 0);
  });
});
test('PREP SQL: nobody can attach preparation to someone else\'s appointment', async () => {
  await as(B, async () => {
    // As themselves: the composite key rejects an appointment they don't own.
    await assert.rejects(db.query("insert into public.appointment_questions(appointment_id,user_id,position,body) values($1,$2,0,'x')", [APPT_A, B]));
    await assert.rejects(db.query("insert into public.appointment_prep(appointment_id,user_id) values($1,$2)", [APPT_A, B]));
    // Pretending to be the owner: RLS rejects the row.
    await assert.rejects(db.query("insert into public.appointment_questions(appointment_id,user_id,position,body) values($1,$2,0,'x')", [APPT_A, A]));
  });
});
test('PREP SQL: Vault links are ownership-checked in SQL; a known document id of another user cannot be linked', async () => {
  await as(B, async () => {
    await assert.rejects(db.query("insert into public.appointment_bring_items(appointment_id,user_id,position,document_id) values($1,$2,0,$3)", [APPT_B, B, DOC_A]), 'B links A document');
    await db.query("insert into public.appointment_bring_items(appointment_id,user_id,position,document_id) values($1,$2,0,$3)", [APPT_B, B, DOC_B]);
  });
  await as(A, async () => {
    await db.query("insert into public.appointment_bring_items(appointment_id,user_id,position,document_id) values($1,$2,1,$3)", [APPT_A, A, DOC_A]);
    await assert.rejects(db.query("insert into public.appointment_bring_items(appointment_id,user_id,position,document_id) values($1,$2,2,$3)", [APPT_A, A, DOC_A]), 'same document twice');
    await assert.rejects(db.query("update public.appointment_bring_items set document_id=$1 where label='ID card'", [DOC_B]), 'document_id is not updatable');
  });
});
test('PREP SQL: an item is either free text or a document link, never both or neither', async () => {
  await as(A, async () => {
    await assert.rejects(db.query("insert into public.appointment_bring_items(appointment_id,user_id,position) values($1,$2,3)", [APPT_A, A]));
    await assert.rejects(db.query("insert into public.appointment_bring_items(appointment_id,user_id,position,label,document_id) values($1,$2,3,'x',$3)", [APPT_A, A, DOC_A]));
    await assert.rejects(db.query("insert into public.appointment_questions(appointment_id,user_id,position,body) values($1,$2,5,'   ')", [APPT_A, A]));
  });
});
test('PREP SQL: ownership columns cannot be rewritten', async () => {
  await as(A, async () => {
    await assert.rejects(db.query('update public.appointment_questions set user_id=$1', [B]));
    await assert.rejects(db.query('update public.appointment_questions set appointment_id=$1', [APPT_A2]));
    await assert.rejects(db.query('update public.appointment_prep set appointment_id=$1', [APPT_A2]));
  });
});
test('PREP SQL: a follow-up must be the user\'s own appointment and is unlinked if that appointment is deleted', async () => {
  await as(B, async () => { await db.query('insert into public.appointment_prep(appointment_id,user_id) values($1,$2)', [APPT_B, B]);
    await assert.rejects(db.query('update public.appointment_prep set follow_up_appointment_id=$1 where appointment_id=$2', [APPT_A2, APPT_B])); });
  await as(A, async () => {
    await db.query("update public.appointment_prep set visit_summary='Rest and fluids',follow_up_on='2030-02-01',follow_up_appointment_id=$1 where appointment_id=$2", [APPT_A2, APPT_A]);
    await db.query('delete from public.appointments where id=$1', [APPT_A2]);
    const prep = (await rows('select follow_up_appointment_id,follow_up_on,visit_summary from public.appointment_prep where appointment_id=$1', [APPT_A]))[0];
    assert.equal(prep.follow_up_appointment_id, null); assert.equal(prep.visit_summary, 'Rest and fluids');
  });
});
test('PREP SQL: anonymous-auth sessions are treated as signed out', async () => {
  await as(A, async () => { for (const t of TABLES) assert.equal((await rows(`select * from public.${t}`)).length, 0, t); }, true);
});
test('PREP SQL: deleting an appointment deletes all of its preparation', async () => {
  await as(A, async () => {
    await db.query('delete from public.appointments where id=$1', [APPT_A]);
    for (const t of TABLES) assert.equal((await rows(`select * from public.${t} where appointment_id=$1`, [APPT_A])).length, 0, t);
  });
  assert.equal((await rows('select * from public.medical_documents where id=$1', [DOC_A])).length, 1, 'the Vault document itself is untouched');
  assert.equal((await rows('select * from public.appointment_bring_items where appointment_id=$1', [APPT_B])).length, 1, 'other users unaffected');
});
