import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadTypeScript } from './load-typescript.mjs';
const read = p => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const model = await loadTypeScript(new URL('../src/features/passport/passport-model.ts', import.meta.url));
const api = await loadTypeScript(new URL('../src/features/passport/passport-api.ts', import.meta.url));
const ux = await loadTypeScript(new URL('../src/design/ux-model.ts', import.meta.url));
function fakeDb(respond) {
  const log = [];
  return { log, from(table) { const calls = []; const b = new Proxy({}, { get(_, name) {
    if (name === 'then') return (ok, fail) => Promise.resolve(respond(table, calls)).then(ok, fail);
    return (...args) => { calls.push([name, ...args]); log.push([table, name, ...args]); return b; }; } }); return b; } };
}

test('Passport fields: trimmed, optional fields omitted, everything bounded like the SQL check', () => {
  const p = model.passportFields({ ...model.EMPTY_PASSPORT, blood_group: 'O+', allergies: [{ name: ' Penicillin ', reaction: '', severity: 'severe' }],
    medications: [{ name: 'Example', dose: ' 5 mg ', how_often: '' }], contacts: [{ name: 'Sara', relation: 'Sister', phone: '+971 50 000 0000' }] });
  assert.deepEqual(p.allergies, [{ name: 'Penicillin', severity: 'severe' }]); assert.deepEqual(p.medications, [{ name: 'Example', dose: '5 mg' }]);
  for (const bad of [{ blood_group: 'Z+' }, { allergies: [{ name: '' }] }, { allergies: [{ name: 'X', severity: 'deadly' }] },
    { contacts: [{ name: 'Sara', phone: 'call me' }] }, { medications: Array.from({ length: 31 }, () => ({ name: 'x' })) }, { notes: 'x'.repeat(2001) }])
    assert.throws(() => model.passportFields({ ...model.EMPTY_PASSPORT, ...bad }), JSON.stringify(bad).slice(0, 50));
  assert.equal(model.isEmpty(model.EMPTY_PASSPORT), true); assert.equal(model.isEmpty({ ...model.EMPTY_PASSPORT, notes: ' x ' }), false);
});
test('Blood group is "Self-reported" unless a Vault document is linked as supporting it', () => {
  assert.equal(model.bloodGroupSource([]), 'Self-reported'); assert.equal(model.bloodGroupSource([{ supports: 'general' }]), 'Self-reported');
  assert.equal(model.bloodGroupSource([{ supports: 'blood_group' }]), 'Supporting document in Vault');
  assert.match(read('src/features/passport/passport-screen.tsx'), /bloodGroupSource\(documents\)/);
});
test('Emergency contacts: tap-to-call needs a confirmation and dials digits only', () => {
  assert.equal(model.telUrl('+971 (50) 000-0000'), 'tel:+971500000000');
  const screen = read('src/features/passport/passport-screen.tsx');
  assert.match(screen, /tr\('Call \{name\} on \{phone\}\?', \{ name: c\.name, phone: c\.phone \}\)/); assert.match(screen, /Linking\.openURL\(telUrl\(c\.phone\)\)/);
  assert.match(screen, /onPress=\{\(\) => \{ setCallError\(false\); setCalling\(c\.phone \+ i\); \}\}/, 'first tap only asks');
});
test('No QR or public sharing yet: only a clearly labelled, disabled "Share (coming soon)"', () => {
  const screen = read('src/features/passport/passport-screen.tsx');
  assert.match(screen, /<Button title=\{tr\('Share \(coming soon\)'\)\} icon="share-2" secondary disabled/);
  const code = (screen + read('src/features/passport/passport-api.ts')).replace(/\/\/.*$/gm, '');
  assert.doesNotMatch(code, /qrcode|react-native-qr|Share\.share|public_url|signedUrl|createSignedUrl|anon/i);
  assert.match(screen, /PASSPORT_TEXT as T/); assert.equal(model.PASSPORT_TEXT.disclaimer, 'Entered by the owner. Not verified by MediLoop or a clinician.');
});
test('Card layout is ready for Arabic: logical flex layout only, labels in one place', () => {
  const screen = read('src/features/passport/passport-screen.tsx');
  assert.doesNotMatch(screen, /\b(marginLeft|marginRight|paddingLeft|paddingRight|left:|right:)|textAlign: '(left|right)'/);
  for (const k of ['title', 'bloodGroup', 'allergies', 'medications', 'conditions', 'contacts', 'notes', 'selfReported']) assert.ok(model.PASSPORT_TEXT[k], k);
});
test('Missing tables on the current hosted database show "Not available yet", not an error', async () => {
  const missing = api.createPassportService('u', fakeDb(() => ({ data: null, error: { code: 'PGRST205', message: 'schema cache' } })));
  await assert.rejects(missing.load(), e => e instanceof api.PassportUnavailable);
  await assert.rejects(missing.save(model.EMPTY_PASSPORT), e => e instanceof api.PassportUnavailable);
  const broken = api.createPassportService('u', fakeDb(() => ({ data: null, error: { code: '08006' } })));
  await assert.rejects(broken.load(), e => !(e instanceof api.PassportUnavailable));
  const screen = read('src/features/passport/passport-screen.tsx');
  assert.match(screen, /if \(e instanceof PassportUnavailable\) setPhase\('unavailable'\)/); assert.match(screen, /\{phase === 'unavailable' && <PassportNotAvailable \/>\}/);
});
test('Passport queries are scoped to the owner; first save inserts, later saves update (no upsert)', async () => {
  let inserted = 0;
  const db = fakeDb((t, calls) => calls.some(c => c[0] === 'update') ? { data: [], error: null } : calls.some(c => c[0] === 'insert') ? (inserted++, { data: { updated_at: 'x' }, error: null }) : { data: [], error: null });
  const svc = api.createPassportService('owner-1', db);
  await svc.load(); await svc.save(model.EMPTY_PASSPORT);
  assert.equal(inserted, 1); assert.ok(!db.log.some(([, n]) => n === 'upsert'));
  for (const t of ['health_passports', 'passport_documents']) assert.ok(db.log.some(([table, n, col, v]) => table === t && n === 'eq' && col === 'user_id' && v === 'owner-1'), t);
});
test('Entry points: Home shortcut and Profile; one passport icon used everywhere', () => {
  assert.equal(ux.FEATURE_ICONS.passport, 'book');
  assert.match(read('src/components/home/home-dashboard.tsx'), /<Shortcut title=\{tr\('Health Passport'\)\} icon=\{FEATURE_ICONS\.passport\} onPress=\{\(\) => router\.navigate\('\/health-passport'\)\} \/>/);
  assert.match(read('src/components/profile/profile-editor.tsx'), /title=\{tr\('Health Passport'\)\} icon=\{FEATURE_ICONS\.passport\}/);
  assert.match(read('src/features/passport/passport-screen.tsx'), /icon=\{FEATURE_ICONS\.passport\}/);
  assert.match(read('src/app/_layout.tsx'), /<Stack\.Screen name="health-passport" \/>/);
});
test('Passport header is the brand ribbon gradient with white text, same in both themes; medications use the pill', async () => {
  const screen = read('src/features/passport/passport-screen.tsx');
  assert.match(screen, /<RibbonBand \/>/); assert.match(screen, /t\.brand\.band\.map/);
  for (const k of ['bandTitle', 'name', 'bandMeta']) assert.match(screen, new RegExp(k + ': \\{ color: t\\.brand\\.onBand'), k);
  assert.doesNotMatch(screen, /t\.color\.ink|t\.color\.onAccent|opacity: 0\.9/, 'header no longer follows the theme button colour');
  assert.equal(ux.MEDICATION_ICON, 'pill'); assert.match(read('src/design/primitives.tsx'), /pill: 'pill'/);
  assert.match(screen, /<Section title=\{T\.medications\} icon=\{MEDICATION_ICON\}>/); assert.doesNotMatch(screen, /'package'/);
  assert.match(read('src/features/appointments/prep-screen.tsx'), /<Icon name=\{MEDICATION_ICON\} size=\{16\} \/>/);
});
