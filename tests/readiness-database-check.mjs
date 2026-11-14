// Readiness Check responses: PostgreSQL checks in memory (PGlite) for insert-only RLS, validation,
// server-side scoring, rate limits and the service_role-only email functions. Not hosted Supabase.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { A, SA, baseSchema, migration } from './pglite-schema.mjs';

const db = new PGlite({ extensions: { pgcrypto } });
await baseSchema(db);
await db.exec(migration('20261117000100_readiness_responses.sql'));
after(() => db.close());

const ALL_ZERO = { blood_group: 'no', medications: 'no', lab_results: 'unknown', questions: 'never', emergency_info: 'no', checkup: 'long_ago' };
const ALL_TOP = { blood_group: 'sure', medications: 'none', lab_results: 'one_place', questions: 'always', emergency_info: 'yes', checkup: 'recent' };
const row = (over = {}) => ({ name: 'Sara', email: 'sara@example.com', lang: 'en', answers: ALL_ZERO, score: 0, consent: true, ...over });
async function asRole(role, fn) {
  if (role === 'authenticated') await db.query("select set_config('request.jwt.claim.sub',$1,false),set_config('request.jwt.claim.session_id',$2,false)", [A, SA]);
  await db.exec('set role ' + role);
  try { return await fn(); } finally { await db.exec('reset role'); }
}
const insert = (r, role = 'anon') => asRole(role, () => db.query(
  'insert into public.readiness_responses(name,email,lang,answers,score,consent) values($1,$2,$3,$4,$5,$6)',
  [r.name, r.email, r.lang, JSON.stringify(r.answers), r.score, r.consent]));
const svc = (sql, args = []) => asRole('service_role', () => db.query(sql, args));
const count = async (email) => (await db.query('select count(*)::int n from public.readiness_responses where email=$1', [email])).rows[0].n;

test('READINESS SQL: RLS is enabled and FORCED', async () => {
  const r = (await db.query("select relrowsecurity, relforcerowsecurity from pg_class where relname='readiness_responses'")).rows[0];
  assert.equal(r.relrowsecurity, true); assert.equal(r.relforcerowsecurity, true);
});
test('READINESS SQL: anon and authenticated can insert but never select, update or delete', async () => {
  await insert(row({ email: 'anon@example.com' }));
  await insert(row({ email: 'user@example.com' }), 'authenticated');
  for (const role of ['anon', 'authenticated']) await asRole(role, async () => {
    await assert.rejects(db.query('select * from public.readiness_responses'), /permission denied/);
    await assert.rejects(db.query('select count(*) from public.readiness_responses'), /permission denied/);
    await assert.rejects(db.query("update public.readiness_responses set unsubscribed = true"), /permission denied/);
    await assert.rejects(db.query('delete from public.readiness_responses'), /permission denied/);
    await assert.rejects(db.query('insert into public.readiness_responses(name,email,answers,score,consent) values ($1,$2,$3,0,true) returning id',
      ['X', 'x@example.com', JSON.stringify(ALL_ZERO)]), /permission denied/, 'no read-back via RETURNING');
  });
  assert.equal(await count('anon@example.com'), 1);
});
test('READINESS SQL: anon cannot set emailed_at, unsubscribed, id or created_at', async () => {
  for (const [col, val] of [['emailed_at', 'now()'], ['unsubscribed', 'true'], ['id', 'gen_random_uuid()'], ['created_at', "now() - interval '2 years'"]])
    await asRole('anon', () => assert.rejects(db.query(`insert into public.readiness_responses(name,email,answers,score,consent,${col}) values ('N','n@example.com','${JSON.stringify(ALL_ZERO)}',0,true,${val})`), /permission denied/, col));
});
test('READINESS SQL: consent, name, email, lang and answers are validated', async () => {
  const bad = [
    row({ consent: false }), row({ name: '' }), row({ name: '   ' }), row({ name: 'x'.repeat(81) }), row({ name: 'Bad\r\nBcc: x@y.z' }),
    row({ email: 'not-an-email' }), row({ email: 'a b@example.com' }), row({ email: 'x'.repeat(250) + '@e.com' }), row({ email: 'a@b.c\r\nBcc:x@y.z' }),
    row({ lang: 'fr' }),
    row({ answers: { ...ALL_ZERO, checkup: 'tomorrow' } }), row({ answers: { blood_group: 'no' } }), row({ answers: { ...ALL_ZERO, extra: 'x' } }),
    row({ answers: { ...ALL_ZERO, questions: 2 } }), row({ answers: [] }),
  ];
  for (const r of bad) await assert.rejects(insert({ ...r, email: r.email }), undefined, JSON.stringify(r).slice(0, 80));
  await insert(row({ name: 'x'.repeat(80), email: '  Mixed.Case@Example.COM ' }));
  assert.equal(await count('mixed.case@example.com'), 1, 'email is trimmed and lower-cased');
});
test('READINESS SQL: the score is recomputed from the answers (client score ignored)', async () => {
  await insert(row({ email: 'score@example.com', answers: ALL_TOP, score: 0 }));
  await insert(row({ email: 'score@example.com', answers: { ...ALL_ZERO, blood_group: 'think', medications: 'none', questions: 'sometimes' }, score: 100 }));
  const scores = (await db.query("select score from public.readiness_responses where email='score@example.com' order by created_at")).rows.map(r => r.score);
  assert.deepEqual(scores, [100, 33]); // 4/12 = 33.3 -> 33
  await insert(row({ email: 'range@example.com', score: 101 })); await insert(row({ email: 'range@example.com', score: -5 }));
  assert.deepEqual((await db.query("select score from public.readiness_responses where email='range@example.com'")).rows.map(r => r.score), [0, 0], 'out-of-range client scores are replaced');
});
test('READINESS SQL: max 5 inserts per email per 24 hours', async () => {
  for (let i = 0; i < 5; i++) await insert(row({ email: 'limit@example.com' }));
  await assert.rejects(insert(row({ email: 'limit@example.com' })), /readiness_rate_limited/);
  await assert.rejects(insert(row({ email: ' LIMIT@example.com' })), /readiness_rate_limited/, 'case/space variants count together');
  await insert(row({ email: 'other@example.com' }));
  await db.query("update public.readiness_responses set created_at = now() - interval '25 hours' where email='limit@example.com'");
  await insert(row({ email: 'limit@example.com' }));
});
test('READINESS SQL: only service_role may call the email functions', async () => {
  for (const role of ['anon', 'authenticated']) await asRole(role, async () => {
    await assert.rejects(db.query('select * from public.readiness_pending(10)'), /permission denied/);
    await assert.rejects(db.query('select public.readiness_mark_emailed(gen_random_uuid())'), /permission denied/);
    await assert.rejects(db.query('select public.readiness_unsubscribe(gen_random_uuid())'), /permission denied/);
    await assert.rejects(db.query('select public.readiness_cleanup()'), /permission denied/);
  });
});
test('READINESS SQL: pending = latest response per address (any score), consent, not emailed, not unsubscribed', async () => {
  await db.exec('delete from public.readiness_responses');
  await insert(row({ email: 'low@example.com', name: 'Low' }));
  await insert(row({ email: 'high@example.com', answers: ALL_TOP }));
  await insert(row({ email: 'twice@example.com', name: 'First' }));
  await db.query("update public.readiness_responses set created_at = now() - interval '1 minute' where email='twice@example.com'");
  await insert(row({ email: 'twice@example.com', name: 'Second' }));
  await insert(row({ email: 'old@example.com' }));
  await db.query("update public.readiness_responses set created_at = now() - interval '15 days' where email='old@example.com'");
  let pending = (await svc('select * from public.readiness_pending(50)')).rows;
  assert.deepEqual(pending.map(p => p.email).sort(), ['high@example.com', 'low@example.com', 'twice@example.com'], 'scores >= 70 get a result email too');
  assert.equal(pending.find(p => p.email === 'high@example.com').score, 100);
  assert.equal(pending.find(p => p.email === 'twice@example.com').name, 'Second');
  assert.deepEqual(Object.keys(pending[0]).sort(), ['answers', 'email', 'id', 'lang', 'name', 'score']);
  const twice = pending.find(p => p.email === 'twice@example.com');
  assert.equal((await svc('select public.readiness_mark_emailed($1) ok', [twice.id])).rows[0].ok, true);
  assert.equal((await db.query("select count(*)::int n from public.readiness_responses where email='twice@example.com' and emailed_at is null")).rows[0].n, 0);
  const low = pending.find(p => p.email === 'low@example.com');
  assert.equal((await svc('select public.readiness_unsubscribe($1) ok', [low.id])).rows[0].ok, true);
  assert.equal((await svc('select public.readiness_unsubscribe(gen_random_uuid()) ok')).rows[0].ok, false);
  pending = (await svc('select * from public.readiness_pending(50)')).rows;
  assert.deepEqual(pending.map(p => p.email), ['high@example.com']);
  assert.equal((await svc('select count(*)::int n from public.readiness_pending(0)')).rows[0].n, 0);
});

// Follow-up sequence. Time is simulated by moving emailed_at / next_email_at into the past.
const state = async email => (await db.query('select id, sequence_step, next_email_at, emailed_at from public.readiness_responses where email=$1 and emailed_at is not null order by created_at desc limit 1', [email])).rows[0];
const due = async () => (await svc('select * from public.readiness_followups_due(100)')).rows;
const hoursBetween = (a, b) => (new Date(a) - new Date(b)) / 3600e3;
test('READINESS SQL: sequence timing: day 3, day 10, then every 30 days, 8 follow-ups in total', async () => {
  await db.exec('delete from public.readiness_responses');
  await insert(row({ email: 'seq@example.com' }));
  const id = (await svc('select id from public.readiness_pending(10)')).rows[0].id;
  await svc('select public.readiness_mark_emailed($1)', [id]);
  let st = await state('seq@example.com');
  assert.equal(st.sequence_step, 0); assert.equal(Math.round(hoursBetween(st.next_email_at, st.emailed_at)), 70, 'due 3 days (minus 2 h) after the result');
  assert.equal((await due()).length, 0, 'nothing due on day 0');
  // Day 3.
  await db.query("update public.readiness_responses set emailed_at = emailed_at - interval '3 days', next_email_at = next_email_at - interval '3 days' where id=$1", [id]);
  let d = await due(); assert.equal(d.length, 1); assert.equal(d[0].step, 1);
  assert.equal((await svc('select public.readiness_mark_followup($1, 1) ok', [id])).rows[0].ok, true);
  assert.equal((await svc('select public.readiness_mark_followup($1, 1) ok', [id])).rows[0].ok, false, 'idempotent');
  st = await state('seq@example.com');
  assert.equal(st.sequence_step, 1); assert.equal(Math.round(hoursBetween(st.next_email_at, st.emailed_at)), 238, 'day 10 after the result');
  assert.equal((await due()).length, 0);
  // Day 10.
  await db.query("update public.readiness_responses set next_email_at = now() - interval '1 minute' where id=$1", [id]);
  d = await due(); assert.equal(d[0].step, 2);
  await svc('select public.readiness_mark_followup($1, 2)', [id]);
  // Monthly tips 3..8.
  for (let step = 3; step <= 8; step++) {
    st = await state('seq@example.com');
    assert.equal(Math.round(hoursBetween(st.next_email_at, new Date()) / 24), 30, `step ${step} due ~30 days later`);
    await db.query("update public.readiness_responses set next_email_at = now() - interval '1 minute' where id=$1", [id]);
    d = await due(); assert.equal(d.length, 1); assert.equal(d[0].step, step);
    assert.equal((await svc('select public.readiness_mark_followup($1, $2) ok', [id, step])).rows[0].ok, true);
  }
  st = await state('seq@example.com');
  assert.equal(st.sequence_step, 8); assert.equal(st.next_email_at, null, 'sequence finished');
  assert.equal((await due()).length, 0);
});
test('READINESS SQL: no follow-ups after unsubscribe; a new response restarts the sequence once', async () => {
  await db.exec('delete from public.readiness_responses');
  await insert(row({ email: 'stop@example.com' }));
  const id = (await svc('select id from public.readiness_pending(10)')).rows[0].id;
  await svc('select public.readiness_mark_emailed($1)', [id]);
  await db.query("update public.readiness_responses set next_email_at = now() - interval '1 minute' where id=$1", [id]);
  assert.equal((await due()).length, 1);
  await svc('select public.readiness_unsubscribe($1)', [id]);
  assert.equal((await due()).length, 0, 'unsubscribed: nothing due');
  assert.equal((await state('stop@example.com')).next_email_at, null);
  assert.equal((await svc('select public.readiness_mark_followup($1, 1) ok', [id])).rows[0].ok, false, 'cannot be advanced after unsubscribe');
  // Re-subscribing by taking the check again (new consent) gives a new result email and one new sequence.
  await insert(row({ email: 'again@example.com' }));
  const first = (await svc('select id from public.readiness_pending(10)')).rows[0].id;
  await svc('select public.readiness_mark_emailed($1)', [first]);
  await db.query("update public.readiness_responses set next_email_at = now() - interval '1 minute' where id=$1", [first]);
  await insert(row({ email: 'again@example.com', answers: ALL_TOP }));
  assert.equal((await due()).length, 0, 'old sequence waits while a newer result email is pending');
  const second = (await svc('select id from public.readiness_pending(10)')).rows[0].id;
  await svc('select public.readiness_mark_emailed($1)', [second]);
  const rows = (await db.query("select id, next_email_at from public.readiness_responses where email='again@example.com' and next_email_at is not null")).rows;
  assert.deepEqual(rows.map(r => r.id), [second], 'only the newest response carries a sequence');
});
test('READINESS SQL: anon cannot set sequence columns; followup functions are service_role only', async () => {
  for (const col of ['sequence_step', 'next_email_at'])
    await asRole('anon', () => assert.rejects(db.query(`insert into public.readiness_responses(name,email,answers,score,consent,${col}) values ('N','n2@example.com','${JSON.stringify(ALL_ZERO)}',0,true,${col === 'sequence_step' ? 3 : 'now()'})`), /permission denied/, col));
  for (const role of ['anon', 'authenticated']) await asRole(role, async () => {
    await assert.rejects(db.query('select * from public.readiness_followups_due(10)'), /permission denied/);
    await assert.rejects(db.query('select public.readiness_mark_followup(gen_random_uuid(), 1)'), /permission denied/);
  });
});
test('READINESS SQL: cleanup deletes responses older than 12 months only', async () => {
  await insert(row({ email: 'ancient@example.com' }));
  await db.query("update public.readiness_responses set created_at = now() - interval '13 months' where email='ancient@example.com'");
  const before = (await db.query('select count(*)::int n from public.readiness_responses')).rows[0].n;
  assert.equal((await svc('select public.readiness_cleanup() n')).rows[0].n, 1);
  assert.equal((await db.query('select count(*)::int n from public.readiness_responses')).rows[0].n, before - 1);
});

// The marketing website (mediloopuae.netlify.app/#check) inserts with the publishable key, i.e. as the
// anon role, POST /rest/v1/readiness_responses with Prefer: return=minimal. This is the query shape
// PostgREST generates for that request (RETURNING 1, no columns read back).
const COLS = ['answers', 'consent', 'email', 'lang', 'name', 'score'];
const postgrest = (returning = 'RETURNING 1', cols = COLS, types = { answers: 'jsonb', consent: 'boolean', email: 'text', lang: 'text', name: 'text', score: 'integer', emailed_at: 'timestamptz', unsubscribed: 'boolean', id: 'uuid' }) =>
  `WITH pgrst_source AS (INSERT INTO "public"."readiness_responses"(${cols.map(c => `"${c}"`).join(', ')}) SELECT ${cols.map(c => `"pgrst_body"."${c}"`).join(', ')}
   FROM (SELECT $1::json AS json_data) pgrst_payload, LATERAL (SELECT ${cols.map(c => `"${c}"`).join(', ')} FROM json_to_record(pgrst_payload.json_data) AS _(${cols.map(c => `"${c}" ${types[c]}`).join(', ')})) pgrst_body ${returning})
   SELECT '' AS total_result_set, pg_catalog.count(_postgrest_t) AS page_total, array[]::text[] AS header, ''::text AS body FROM (SELECT * FROM pgrst_source) _postgrest_t`;
const website = { name: 'Website Visitor', email: 'Visitor@Example.com', lang: 'en', score: 58,
  answers: { blood_group: 'think', medications: 'some', lab_results: 'scattered', questions: 'sometimes', emergency_info: 'maybe', checkup: 'recent' }, consent: true };
test('READINESS SQL: the website insert (anon, PostgREST, return=minimal) succeeds and is stored normalised', async () => {
  const r = await asRole('anon', () => db.query(postgrest(), [JSON.stringify(website)]));
  assert.equal(Number(r.rows[0].page_total), 1);
  const stored = (await db.query("select name, email, lang, answers, score, consent, emailed_at, unsubscribed from public.readiness_responses where email='visitor@example.com'")).rows;
  assert.equal(stored.length, 1);
  assert.deepEqual(stored[0], { name: 'Website Visitor', email: 'visitor@example.com', lang: 'en', answers: website.answers, score: 58, consent: true, emailed_at: null, unsubscribed: false });
});
test('READINESS SQL: anything beyond that insert is refused for anon (read-back, extra columns, bad payloads)', async () => {
  const run = (q, body) => asRole('anon', () => db.query(q, [JSON.stringify(body)]));
  await assert.rejects(run(postgrest('RETURNING "public"."readiness_responses".*'), { ...website, email: 'rep@example.com' }), /permission denied|row-level security/, 'return=representation is refused');
  await assert.rejects(run(postgrest('RETURNING "public"."readiness_responses"."id"'), { ...website, email: 'rep@example.com' }), /permission denied|row-level security/);
  for (const extra of ['emailed_at', 'unsubscribed', 'id'])
    await assert.rejects(run(postgrest('RETURNING 1', [...COLS, extra]), { ...website, email: 'extra@example.com', emailed_at: null, unsubscribed: false, id: '00000000-0000-4000-8000-000000000000' }), /permission denied/, extra);
  await assert.rejects(run(postgrest(), { ...website, consent: false }));
  await assert.rejects(run(postgrest(), { ...website, answers: { ...website.answers, checkup: 'yesterday' } }), /readiness_invalid_answers/);
  await assert.rejects(run(postgrest(), { ...website, email: 'nope' }));
  assert.equal(await count('rep@example.com') + await count('extra@example.com'), 0);
  // The website's own score is replaced by the server's computation from the answers.
  await run(postgrest(), { ...website, email: 'cheat@example.com', score: 100 });
  assert.equal((await db.query("select score from public.readiness_responses where email='cheat@example.com'")).rows[0].score, 58);
});
