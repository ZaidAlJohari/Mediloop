// PostgreSQL (PGlite, in memory) checks for 20261115000100_volunteer_campaigns.sql.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
const db = new PGlite();
const A = '11111111-1111-4111-8111-111111111111';
await db.exec(`create role anon; create role authenticated; create role service_role; create schema auth;
create table auth.users(id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
create function auth.jwt() returns jsonb language sql stable as $$select jsonb_build_object('is_anonymous',nullif(current_setting('request.jwt.claim.is_anonymous',true),''))$$;
grant usage on schema auth to anon, authenticated, service_role; grant execute on function auth.uid(), auth.jwt() to anon, authenticated, service_role;
grant usage on schema public to anon, authenticated, service_role;`);
await db.exec(readFileSync(new URL('../supabase/migrations/20261115000100_volunteer_campaigns.sql', import.meta.url), 'utf8'));
after(() => db.close());
async function as(role, user, fn, anonymous = '') {
  await db.query("select set_config('request.jwt.claim.sub',$1,false), set_config('request.jwt.claim.is_anonymous',$2,false)", [user ?? '', anonymous]);
  await db.exec(`set role ${role}`);
  try { return await fn(); } finally { await db.exec('reset role'); }
}
const insert = (title, starts, ends, extra = {}) => db.query(`insert into public.volunteer_campaigns(title, organisation, category, emirate, starts_on, ends_on, source_url, latitude, longitude)
  values ($1, 'Org', $2, $3, $4::date, $5::date, $6, $7, $8)`, [title, extra.category ?? 'blood_donation', extra.emirate ?? 'sharjah', starts, ends,
  extra.url ?? 'https://example.ae/c', extra.lat ?? null, extra.lon ?? null]);

test('CAMPAIGNS: signed-in users see only current campaigns; ended ones are hidden automatically', async () => {
  await insert('Current drive', '2026-01-01', '2999-01-01');
  await db.query(`insert into public.volunteer_campaigns(title, organisation, category, emirate, starts_on, ends_on, source_url)
    values ('Ended drive','Org','community','dubai', current_date - 10, current_date - 2, 'https://example.ae/old')`);
  const rows = await as('authenticated', A, () => db.query('select title from public.volunteer_campaigns').then(r => r.rows.map(x => x.title)));
  assert.deepEqual(rows, ['Current drive']);
});
test('CAMPAIGNS: anonymous visitors and anonymous accounts cannot read', async () => {
  await assert.rejects(as('anon', null, () => db.query('select * from public.volunteer_campaigns')), /permission denied/);
  const rows = await as('authenticated', A, () => db.query('select * from public.volunteer_campaigns').then(r => r.rows), 'true');
  assert.equal(rows.length, 0);
});
test('CAMPAIGNS: nobody can insert, update or delete through the API', async () => {
  for (const sql of ["insert into public.volunteer_campaigns(title, organisation, category, emirate, starts_on, ends_on, source_url) values ('x','y','community','dubai',current_date,current_date,'https://a.ae')",
    "update public.volunteer_campaigns set title = 'hacked'", 'delete from public.volunteer_campaigns'])
    await assert.rejects(as('authenticated', A, () => db.query(sql)), /permission denied/);
});
test('CAMPAIGNS: invalid rows are rejected (http link, unknown emirate/category, dates, half coordinates)', async () => {
  for (const bad of [{ url: 'http://example.ae' }, { url: 'javascript:alert(1)' }, { emirate: 'doha' }, { category: 'party' }, { lat: 25.3 }, { lat: 40, lon: 55 }])
    await assert.rejects(insert('Bad', '2999-01-01', '2999-01-02', bad));
  await assert.rejects(insert('Backwards', '2999-01-05', '2999-01-01'));
});
