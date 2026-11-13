import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import { loadTypeScript } from './load-typescript.mjs';
const read = p => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const G = await loadTypeScript(new URL('../src/lib/guest-client.ts', import.meta.url));
// guest-mode.ts imports React only for its hook; stub it to test the switch and the sheet signal.
const modeSource = ts.transpileModule(read('src/lib/guest-mode.ts').replace("import { useSyncExternalStore } from 'react';", 'const useSyncExternalStore = () => false;'),
  { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
const M = await import('data:text/javascript;base64,' + Buffer.from(modeSource).toString('base64'));

test('Guest data client: reads are empty, nothing is invented, nothing is sent', async () => {
  let blocked = 0;
  const db = G.createGuestClient(() => { blocked++; });
  assert.deepEqual(await db.from('health_measurements').select('*').eq('user_id', G.GUEST_USER_ID).order('recorded_at', { ascending: false }).limit(20), { data: [], error: null, count: 0, status: 200 });
  assert.deepEqual((await db.from('profiles').select('*').eq('id', 'x').maybeSingle()).data, null);
  assert.equal((await db.from('profiles').select('*').single()).error.code, 'PGRST116');
  assert.equal((await db.from('appointments').select('id', { count: 'exact', head: true })).data, null);
  assert.equal(blocked, 0, 'reading never asks for an account');
  // The services' "same user?" checks pass with the internal guest id; no e-mail, no name.
  const { data: { user } } = await db.auth.getUser();
  assert.equal(user.id, G.GUEST_USER_ID); assert.equal(user.email, undefined);
  assert.equal((await db.auth.getSession()).data.session.user.id, G.GUEST_USER_ID);
});

test('Guest data client: every write, RPC, Medi AI call and Vault upload is refused and asks for an account', async () => {
  let blocked = 0;
  const db = G.createGuestClient(() => { blocked++; });
  const refused = r => { assert.equal(r.data, null); assert.equal(r.error.code, 'guest_mode'); };
  refused(await db.from('health_measurements').insert({ value: 1 }).select().single());
  refused(await db.from('appointments').update({ status: 'cancelled' }).eq('id', 'x').select().single());
  refused(await db.from('appointments').delete().eq('id', 'x').select('id'));
  refused(await db.from('passports').upsert({}));
  refused(await db.rpc('vault_status'));
  refused(await db.functions.invoke('medi-ai', { body: {} }));
  refused(await db.storage.from('medical-vault').upload('a', new Uint8Array()));
  assert.equal(blocked, 7);
  assert.ok(new G.GuestModeError() instanceof Error);
});

test('requireAccount(): allows signed-in use, opens the sheet for guests; listeners hear the switch after render', async () => {
  let sheets = 0;
  const off = M.onAccountRequired(() => { sheets++; });
  assert.equal(M.isGuestMode(), false);
  assert.equal(M.requireAccount(), true); assert.equal(sheets, 0);
  M.setGuestMode(true);
  assert.equal(M.isGuestMode(), true, 'the value changes at once for screens rendering in the same pass');
  assert.equal(M.requireAccount(), false); assert.equal(sheets, 1);
  M.notifyAccountRequired(); assert.equal(sheets, 2);
  M.setGuestMode(false);
  M.notifyAccountRequired(); assert.equal(sheets, 2, 'never shown to signed-in users');
  off(); M.setGuestMode(true); M.requireAccount(); assert.equal(sheets, 2);
  M.setGuestMode(false);
});

test('Data screens use the guest-aware client; sign-up, log-in, links and public share pages keep the real one', () => {
  for (const f of ['src/features/health/health-service.ts', 'src/features/appointments/appointment-service.ts', 'src/features/appointments/prep-service.ts',
    'src/features/passport/passport-service.ts', 'src/features/profile/profile-service.ts', 'src/features/medi-ai/chat-service.ts', 'src/features/vault/vault-service.ts',
    'src/features/care/care-screen.tsx', 'src/features/passport/share-manager.tsx', 'src/features/appointments/upcoming-appointments.tsx', 'src/features/community/volunteer-service.ts']) {
    const s = read(f); assert.match(s, /getDataClient/, f); assert.doesNotMatch(s, /getSupabase/, f);
  }
  for (const f of ['src/components/auth/auth-form.tsx', 'src/components/auth/resend-email.tsx', 'src/app/auth/callback.tsx', 'src/features/passport/public-passport.tsx', 'src/features/auth/auth-provider.tsx'])
    assert.match(read(f), /getSupabase\(\)/, f);
});

test('Guest mode is a local flag only: no Supabase account, cleared on sign-in, app screens open for guests', () => {
  const provider = read('src/features/auth/auth-provider.tsx'), storage = read('src/features/auth/guest-storage.ts');
  assert.doesNotMatch(provider + storage, /signInAnonymously|signUp\(/, 'no anonymous or real account is created');
  assert.match(provider, /const guest = guestFlag && !state\.session;/);
  assert.match(provider, /if \(session && \(event === 'SIGNED_IN' \|\| event === 'PASSWORD_RECOVERY'\)\) \{ setGuestFlag\(false\); void writeGuestFlag\(false\); \}/);
  assert.match(storage, /AsyncStorage\.setItem\(GUEST_KEY, '1'\)/);
  const layout = read('src/app/_layout.tsx');
  assert.match(layout, /<Stack\.Protected guard=\{!!auth\.session \|\| auth\.guest\} redirectTo="\/welcome">/);
  assert.match(layout, /<Stack\.Protected guard=\{!auth\.session\} redirectTo="\/">/, 'guests can still reach sign-up and log-in');
  assert.match(layout, /<AccountSheet \/>/);
  const welcome = read('src/app/welcome.tsx');
  assert.match(welcome, /tr\('Look around without an account'\)[^]*onPress=\{\(\) => void enterGuest\(\)\}/);
});

test('Blocked for guests (sheet first): adding/editing, Medi AI messages and voice, Passport editing and sharing, reminders', () => {
  const checks = {
    'src/components/health/health-screen.tsx': /function openForm\(original\?: HealthMeasurement\) \{\n\s+if \(!requireAccount\(\)\) return;/,
    'src/components/home/home-dashboard.tsx': /function addReading\(metric\?: HealthMetricType\) \{\n\s+if \(!requireAccount\(\)\) return;/,
    'src/features/appointments/appointments-screen.tsx': /\{if\(!requireAccount\(\)\)return;setForm\(\{id:randomUUID\(\),existing:false/,
    'src/features/appointments/reminder-card.tsx': /async function save\([^)]*\) \{\n\s+if \(!requireAccount\(\)\) return;/,
    'src/features/medi-ai/chat-screen.tsx': /async function send\(\) \{\n[^\n]*\n[^\n]*\n\s+if \(!requireAccount\(\)\) return;\n\s+nearBottom/,
    'src/features/medi-ai/voice-button.tsx': /async function start\(\) \{\n\s+if \(!requireAccount\(\)\) return;/,
    'src/features/passport/passport-screen.tsx': /onPress=\{\(\) => \{ if \(requireAccount\(\)\) setEditing\(true\); \}\}/,
    'src/features/passport/share-manager.tsx': /onPress=\{\(\) => \{ if \(requireAccount\(\)\) setComposing\(true\); \}\}/,
  };
  for (const [f, re] of Object.entries(checks)) assert.match(read(f), re, f);
  // Health: the "?add=" deep link cannot open the form for a guest either.
  assert.match(read('src/components/health/health-screen.tsx'), /consumed\.current = params\.add;\n\s+if \(!requireAccount\(\)\)/);
  // Vault and Care Circle are whole features behind an account.
  assert.match(read('src/features/vault/vault-screen.tsx'), /if\(guest\)return <GuestLocked title=\{tr\('Medical Vault'\)\}/);
  assert.match(read('src/app/care-circle.tsx'), /if \(guest\) return <GuestLocked title=\{tr\('Care Circle'\)\}/);
  // Profile: guest card with Create account + Exit guest mode; no profile form, sign-out or account deletion.
  const profile = read('src/components/profile/profile-editor.tsx');
  assert.match(profile, /tr\('Exit guest mode'\)[^\n]*onPress=\{\(\) => void exitGuest\(\)\}/);
  assert.match(profile, /\{!guest && <Card style=\{\{ gap: 12 \}\}><SectionHeader title=\{tr\('Privacy \/ Account'\)\}/);
  assert.match(profile, /\{!guest && state\.status !== 'loading' && !loadFailed && <>/);
});

test('Stays fully usable for guests: Nearby, the Volunteer map and emergency numbers (no account checks there)', () => {
  for (const f of ['src/features/nearby/nearby-screen.tsx', 'src/features/nearby/emergency-hub.tsx', 'src/components/safety/emergency-contacts.tsx',
    'src/features/community/volunteer-screen.tsx', 'src/features/community/volunteer-map.tsx', 'src/features/nearby/place-card.tsx'])
    assert.doesNotMatch(read(f), /requireAccount|GuestLocked/, f);
  assert.match(read('src/app/(tabs)/nearby.tsx'), /useDataUserId\(\)/);
  assert.match(read('src/features/community/volunteer-screen.tsx'), /tr\('Dated campaigns are shown once you have an account\. Places on the map work without one\.'\)/);
});

test('Guest banner on every screen; "Create account" remembers the screen and returns there after sign-in', () => {
  const primitives = read('src/design/primitives.tsx');
  assert.match(primitives, /<Text style=\{ui\.body\}>\{subtitle\}<\/Text>\n\s+<GuestBanner \/>/, 'every PageHeader shows it');
  assert.match(primitives, /if \(!guest\) return null;/);
  assert.match(read('src/components/home/home-dashboard.tsx'), /<GuestBanner \/>/);
  assert.match(read('src/features/medi-ai/chat-screen.tsx'), /<GuestBanner \/>/);
  // RTL-safe: no left/right-specific spacing in the new guest UI.
  for (const f of ['src/features/auth/guest-ui.tsx', 'src/components/auth/resend-email.tsx', 'src/app/auth/callback.tsx'])
    assert.doesNotMatch(read(f), /(margin|padding)(Left|Right)|textAlign: '(left|right)'|left:|right:/, f);
  assert.match(read('src/features/auth/guest-actions.ts'), /await rememberReturnTo\(currentPath\);\n\s+router\.push\('\/register'\);/);
  assert.match(read('src/features/auth/return-to-gate.tsx'), /takeReturnTo\(\)\.then\(to => \{ if \(active && to\) router\.replace/);
  // The sheet keeps them where they are: closing it does nothing else.
  const sheet = read('src/features/auth/guest-ui.tsx');
  assert.match(sheet, /<Button title=\{tr\('Not now'\)\} secondary onPress=\{close\} \/>/);
});
