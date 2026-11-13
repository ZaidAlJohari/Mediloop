import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadTypeScript } from './load-typescript.mjs';
const read = p => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const m = await loadTypeScript(new URL('../src/features/passport/share-model.ts', import.meta.url));
const api = await loadTypeScript(new URL('../src/features/passport/share-api.ts', import.meta.url));
const TOKEN = 'AbCdEfGhIjKlMnOpQrStUv';

test('Defaults share what a paramedic needs; name and notes stay off until the owner adds them', () => {
  assert.deepEqual([...m.DEFAULT_SECTIONS], ['blood_group', 'allergies', 'medications', 'conditions', 'contacts']);
  assert.deepEqual([...m.EXPIRY_HOURS], [1, 24, 168]);
  assert.equal(m.shareUrl(TOKEN), 'https://mediloop.expo.app/p#' + TOKEN); assert.throws(() => m.shareUrl('../evil'));
});
test('Share links open on the MediLoop site in use: production or a preview on web, production otherwise', () => {
  for (const o of ['https://mediloop.expo.app', 'https://mediloop--5dnybt38hy.expo.app', 'https://mediloop--demo-day.expo.app'])
    assert.equal(m.shareUrl(TOKEN, o), o + '/p#' + TOKEN, o);
  for (const o of [null, undefined, '', 'http://localhost:8081', 'http://mediloop.expo.app', 'https://evil.expo.app', 'https://mediloop.expo.app.evil.com',
    'https://mediloop--x.expo.app/', 'https://mediloop--X.expo.app', 'https://xmediloop.expo.app', 'https://mediloop---x.expo.app', 'https://mediloop.expo.app:444'])
    assert.equal(m.shareUrl(TOKEN, o), 'https://mediloop.expo.app/p#' + TOKEN, String(o));
  const mgr = read('src/features/passport/share-manager.tsx');
  assert.match(mgr, /Platform\.OS === 'web' && typeof window !== 'undefined' \? window\.location\.origin : null/, 'native always uses production');
  assert.match(mgr, /shareUrl\(r\.token, shareOrigin\(currentOrigin\(\)\)\)/);
  assert.equal(m.tokenFromHash('#' + TOKEN), TOKEN); assert.equal(m.tokenFromHash(TOKEN), TOKEN);
  for (const bad of ['', '#', '#short', '#' + TOKEN + '&x=1', null, undefined]) assert.equal(m.tokenFromHash(bad), null);
  assert.equal(m.isActive({ revoked_at: null, expires_at: '2999-01-01T00:00:00Z' }), true); assert.equal(m.isActive({ revoked_at: 'x', expires_at: '2999-01-01T00:00:00Z' }), false);
});
test('The public page renders only the sections that were shared, even if the response carried more', () => {
  const r = m.parseShared({ sections: ['allergies', 'bogus'], expires_at: 'x', updated_at: null,
    passport: { allergies: [{ name: 'Penicillin' }, 'junk', { nope: 1 }], notes: 'private', blood_group: 'O+', name: 'Owner' } });
  assert.deepEqual(r.sections, ['allergies']); assert.deepEqual(r.passport, { allergies: [{ name: 'Penicillin' }] });
  assert.equal(m.parseShared({ sections: [], expires_at: 'x', passport: {} }), null); assert.equal(m.parseShared(null), null);
});
function fakeDb(respond) { return { rpc: async (...a) => respond('rpc', a), from() { const b = new Proxy({}, { get(_, n) { if (n === 'then') return (ok, f) => Promise.resolve(respond('table', [])).then(ok, f); return () => b; } }); return b; } }; }
test('Owner API: missing tables/functions mean "not available yet"; refusals become plain messages', async () => {
  const missing = api.createShareService('u', fakeDb(() => ({ data: null, error: { code: 'PGRST202', message: 'Could not find the function' } })));
  await assert.rejects(missing.create(['allergies'], 24), e => e instanceof api.SharingUnavailable);
  await assert.rejects(missing.list(), e => e instanceof api.SharingUnavailable);
  const refused = api.createShareService('u', fakeDb(() => ({ data: { ok: false, reason: 'no_passport' }, error: null })));
  await assert.rejects(refused.create(['allergies'], 24), /Save your Health Passport first/);
  const ok = api.createShareService('u', fakeDb(() => ({ data: { ok: true, token: TOKEN, expires_at: 'x' }, error: null })));
  assert.deepEqual(await ok.create(['allergies'], 24), { token: TOKEN, expires_at: 'x' });
});
test('UI: token shown once and never stored; QR black on white; public page noindex, signed-out, generic errors', () => {
  const mgr = read('src/features/passport/share-manager.tsx'), pub = read('src/features/passport/public-passport.tsx'), layout = read('src/app/_layout.tsx');
  assert.doesNotMatch(mgr, /AsyncStorage|localStorage/); assert.match(mgr, /It is shown only now/);
  assert.match(mgr, /color="#000000" backgroundColor="#FFFFFF"/); assert.match(mgr, /Revoke/);
  assert.match(pub, /<meta name="robots" content="noindex, nofollow, noarchive" \/>/); assert.match(pub, /<meta name="referrer" content="no-referrer" \/>/);
  assert.match(pub, /only=\{state\.data\.sections\}/); assert.match(pub, /Self-reported by the owner, not verified/);
  assert.match(pub, /body\?\.error === 'not_found' \? 'invalid' : status === 404 \? 'not_yet'/, 'missing function -> not available yet');
  const share = layout.indexOf('<Stack.Screen name="p" />');
  assert.ok(share > layout.lastIndexOf('</Stack.Protected>'), 'share page is outside the auth guards, after both of them');
  assert.doesNotMatch(read('src/features/passport/passport-screen.tsx'), /Share \(coming soon\)/);
});
test('The share token never appears in a path, query string, Referer or log', async () => {
  const { existsSync } = await import('node:fs');
  assert.equal(existsSync(new URL('../src/app/p/[token].tsx', import.meta.url)), false, 'no route puts the token in a path');
  const pub = read('src/features/passport/public-passport.tsx'), mgr = read('src/features/passport/share-manager.tsx');
  assert.match(pub, /tokenFromHash\(window\.location\.hash\)/, 'read from the fragment, in the browser');
  assert.match(pub, /functions\.invoke\('passport-view', \{ body: \{ token \} \}\)/, 'sent only in a POST body');
  assert.doesNotMatch(pub + mgr, /console\.|\?token=|\/p\/\$\{|searchParams/);
  assert.match(pub, /<meta name="referrer" content="no-referrer" \/>/);
  assert.doesNotMatch(read('supabase/functions/passport-view/index.js') + read('supabase/functions/passport-view/handler.ts'), /console\.|diagnostic/, 'the function logs nothing');
});

/** Root Stack: each screen with the guard and redirect target of its Stack.Protected group. */
function rootScreens(layout) {
  const body = layout.slice(layout.indexOf('<Stack screenOptions'), layout.lastIndexOf('</Stack>'));
  const screens = []; let group = null;
  for (const t of body.matchAll(/<Stack\.Protected guard=\{([^}]+)\}(?: redirectTo="([^"]*)")?>|<\/Stack\.Protected>|<Stack\.Screen name="([^"]+)"/g)) {
    if (t[0].startsWith('</')) group = null;
    else if (t[1]) group = { guard: t[1].trim(), redirectTo: t[2] ?? null };
    else screens.push({ name: t[3], guard: group?.guard ?? null, redirectTo: group?.redirectTo ?? null });
  }
  return screens;
}
// Guests (local preview flag) count as "in the app" for the app group but stay signed out for the auth group.
const allowed = (guard, signedIn, guest = false) => guard === null ? true : guard === '!!auth.session' ? signedIn
  : guard === '!!auth.session || auth.guest' ? signedIn || guest : guard === '!auth.session' ? !signedIn : assert.fail('unknown guard ' + guard);
/** Where a guarded screen sends you: expo-router 58 uses the group's redirectTo (else the anchor or the
 *  first unguarded route in FILE order, which is /p). "/" is the (tabs) index. */
const routeOf = href => href === '/' ? '(tabs)' : href.replace(/^\//, '');
test('"/" and every guarded screen land on welcome when signed out and on (tabs) when signed in; never on the share page', () => {
  const screens = rootScreens(read('src/app/_layout.tsx'));
  assert.ok(screens.length >= 12 && screens.some(s => s.name === 'p' && s.guard === null), 'parsed the root Stack, p is unguarded');
  for (const signedIn of [false, true]) {
    const blocked = screens.filter(s => !allowed(s.guard, signedIn));
    assert.ok(blocked.length > 0);
    for (const s of blocked) {
      assert.ok(s.redirectTo, `${s.name} needs an explicit redirectTo (the router 58 default would be /p)`);
      const target = screens.find(x => x.name === routeOf(s.redirectTo));
      assert.ok(target && allowed(target.guard, signedIn), `${s.name} -> ${s.redirectTo} must be reachable`);
      assert.equal(target.name, signedIn ? '(tabs)' : 'welcome', `${signedIn ? 'signed in' : 'signed out'}: ${s.name}`);
      assert.notEqual(target.name, 'p');
    }
  }
  // "/" itself is (tabs): signed out it is guarded and goes to /welcome.
  assert.equal(screens.find(s => s.name === '(tabs)').redirectTo, '/welcome');
});
