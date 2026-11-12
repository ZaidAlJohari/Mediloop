import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadTypeScript } from './load-typescript.mjs';
const read = p => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const api = await loadTypeScript(new URL('../src/features/care/care-api.ts', import.meta.url));
const db = respond => ({ rpc: async (fn, args) => respond(fn, args) });

test('Care Circle: missing functions mean "not available yet"; codes are checked before any request', async () => {
  const missing = api.createCareService(db(() => ({ data: null, error: { code: 'PGRST202' } })));
  await assert.rejects(missing.members(), e => e instanceof api.CareUnavailable);
  let called = 0;
  const svc = api.createCareService(db(() => { called++; return { data: { ok: true }, error: null }; }));
  await assert.rejects(svc.accept('not a code'), /not valid/); assert.equal(called, 0);
  const refused = api.createCareService(db(() => ({ data: { ok: false, reason: 'invalid' }, error: null })));
  await assert.rejects(refused.accept('A'.repeat(22)), /already used, or has expired/);
  assert.deepEqual([...api.CARE_SCOPES], ['appointments', 'passport'], 'v1 scopes only');
});
test('Care Circle UI: read-only, default none, whose data is labelled, adults only, no direct table access', () => {
  const ui = read('src/features/care/care-screen.tsx'), a = read('src/features/care/care-api.ts');
  assert.match(ui, /MediLoop does not support managing someone else’s account or children’s accounts in this version/);
  assert.match(ui, /Nothing is shared until you turn it on/); assert.match(ui, /READ-ONLY/); assert.match(ui, /’s information · read-only/);
  assert.match(ui, /Their access ended immediately/);
  assert.doesNotMatch(a, /\.from\(/, 'all access goes through the checked server functions');
  assert.match(read('src/app/_layout.tsx'), /<Stack\.Screen name="care-circle" \/>/);
  const mig = read('supabase/migrations/20261114000200_care_circle.sql');
  assert.doesNotMatch(mig, /create policy [^;]* on public\.(appointments|health_passports|profiles|appointment_prep|appointment_questions|medical_documents)/i, 'no existing table is widened');
});
test('Care Circle identity: masked email shown, confirmation required before toggles, invitee told in advance', () => {
  const ui = read('src/features/care/care-screen.tsx');
  assert.match(ui, /ltr\(m\.member_email_masked\)/); assert.match(ui, /locked = busy \|\| !m\.identity_confirmed/);
  assert.match(ui, /Yes, I know this person/); assert.match(ui, /await service\.confirm\(m\.id\)/);
  assert.match(ui, /sees your name and a masked version of your email/);
  assert.match(read('src/features/care/care-api.ts'), /confirm: \(id: string\) => call<boolean>\('confirm_care_member'/);
});
