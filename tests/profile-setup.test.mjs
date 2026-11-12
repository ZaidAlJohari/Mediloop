import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadTypeScript } from './load-typescript.mjs';
const read = p => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const m = await loadTypeScript(new URL('../src/features/profile/setup-model.ts', import.meta.url));
const full = { date_of_birth: '2000-01-01', height_cm: 175, weight_kg: 70 };

test('Setup is offered only while date of birth, height or weight is missing', () => {
  assert.equal(m.missingBasics(null), true);
  assert.equal(m.missingBasics(full), false);
  for (const k of Object.keys(full)) assert.equal(m.missingBasics({ ...full, [k]: null }), true, k);
});
test('Setup is never offered twice, after "later", or outside the main app (e.g. a share link)', () => {
  assert.equal(m.shouldOfferSetup({ flag: null, profile: null, firstSegment: '(tabs)' }), true);
  assert.equal(m.shouldOfferSetup({ flag: null, profile: null, firstSegment: undefined }), true);
  assert.equal(m.shouldOfferSetup({ flag: 'later', profile: null, firstSegment: '(tabs)' }), false);
  assert.equal(m.shouldOfferSetup({ flag: 'done', profile: null, firstSegment: '(tabs)' }), false);
  for (const seg of ['p', 'setup', 'care-circle', 'login']) assert.equal(m.shouldOfferSetup({ flag: null, profile: null, firstSegment: seg }), false, seg);
  assert.equal(m.shouldOfferSetup({ flag: null, profile: full, firstSegment: '(tabs)' }), false);
  assert.equal(m.parseSetupFlag('done'), 'done'); assert.equal(m.parseSetupFlag('x'), null); assert.equal(m.parseSetupFlag(null), null);
  assert.equal(m.setupKey('u1'), 'mediloop.profile-setup.u1');
});
test('Age is whole years and handles birthdays not yet reached', () => {
  const today = new Date(2026, 10, 13);
  assert.equal(m.ageFrom('2000-11-13', today), 26); assert.equal(m.ageFrom('2000-11-14', today), 25);
  assert.equal(m.ageFrom('bad', today), null); assert.equal(m.ageFrom('2030-01-01', today), null);
});
test('Setup screen: "Set up later" and Save both exist, setup is a signed-in screen after (tabs), gate is mounted', () => {
  const s = read('src/components/profile/profile-setup.tsx');
  assert.match(s, /tr\('Set up later'\)/); assert.match(s, /tr\('Save and continue'\)/);
  assert.match(s, /finish\('later'\)/); assert.match(s, /remember\(userId, 'done'\)/);
  const layout = read('src/app/_layout.tsx');
  assert.ok(layout.indexOf('name="(tabs)"') < layout.indexOf('name="setup"'), '(tabs) stays first for signed-in users');
  assert.ok(layout.indexOf('name="setup"') < layout.indexOf('<Stack.Protected guard={!auth.session}>'), 'setup is in the signed-in group');
  assert.match(layout, /<SetupGate \/>/);
});
