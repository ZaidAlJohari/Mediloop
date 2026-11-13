import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadTypeScript } from './load-typescript.mjs';
const read = p => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const L = await loadTypeScript(new URL('../src/features/auth/auth-links.ts', import.meta.url));

test('Sign-up and resend send people back to /auth/callback (web) or the app deep link (native)', () => {
  assert.equal(L.redirectUrlFor('web', 'https://mediloop.expo.app', () => 'x'), 'https://mediloop.expo.app/auth/callback');
  assert.equal(L.redirectUrlFor('web', undefined, () => 'x'), null);
  assert.equal(L.redirectUrlFor('ios', undefined, p => 'mediloop://' + p), 'mediloop://auth/callback');
  assert.equal(L.redirectUrlFor('android', undefined, p => 'exp://192.168.1.2:8081/--/' + p), 'exp://192.168.1.2:8081/--/auth/callback');
  const form = read('src/components/auth/auth-form.tsx'), resend = read('src/components/auth/resend-email.tsx');
  assert.match(form, /supabase\.auth\.signUp\(\{ \.\.\.credentials, options: \{ emailRedirectTo: emailRedirectTo\(\) \} \}\)/);
  assert.match(resend, /auth\.resend\(\{ type: 'signup', email: email\.trim\(\), options: \{ emailRedirectTo: emailRedirectTo\(\) \} \}\)/);
  const redirect = read('src/features/auth/auth-redirect.ts');
  assert.match(redirect, /window\.location\.origin/); assert.match(redirect, /Linking\.createURL\(path\)/);
});

test('The Supabase client uses PKCE; detectSessionInUrl stays false because the callback page exchanges the code', () => {
  const client = read('src/lib/supabase.ts');
  assert.match(client, /flowType: 'pkce'/);
  assert.match(client, /detectSessionInUrl: false/);
  assert.match(client, /racing the\s+\/\/ callback page into a second exchange/);
});

test('Callback links: PKCE code (+ flow id), token hash, implicit tokens, provider errors, and nothing', () => {
  const p = L.urlParams('https://mediloop.expo.app/auth/callback?code=abc-123&sb_flow_id=f1');
  assert.deepEqual(L.readCallback(p), { kind: 'code', code: 'abc-123', flowId: 'f1' });
  assert.deepEqual(L.readCallback(L.urlParams('mediloop://auth/callback?code=abc')), { kind: 'code', code: 'abc', flowId: null });
  assert.deepEqual(L.readCallback({ code: ['abc', 'zzz'] }), { kind: 'code', code: 'abc', flowId: null });   // router array param
  assert.deepEqual(L.readCallback({ token_hash: 'h', type: 'signup' }), { kind: 'token_hash', tokenHash: 'h', type: 'signup' });
  assert.deepEqual(L.readCallback({ token_hash: 'h', type: 'hack' }), { kind: 'error', reason: 'invalid' });
  assert.deepEqual(L.readCallback(L.urlParams('https://x/auth/callback#access_token=a&refresh_token=r&type=signup')), { kind: 'tokens', accessToken: 'a', refreshToken: 'r', recovery: false });
  // Supabase reports an expired or used link in the query (PKCE) or the fragment (implicit).
  assert.deepEqual(L.readCallback(L.urlParams('https://x/auth/callback?error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired')), { kind: 'error', reason: 'expired' });
  assert.deepEqual(L.readCallback(L.urlParams('https://x/auth/callback#error=server_error&error_code=unexpected_failure')), { kind: 'error', reason: 'invalid' });
  assert.deepEqual(L.readCallback({}), { kind: 'missing' });
  assert.deepEqual(L.urlParams(null), {});
});

test('Exchange failures map to plain explanations (expired, other device, offline, invalid)', () => {
  assert.equal(L.callbackProblem({ code: 'otp_expired' }), 'expired');
  assert.equal(L.callbackProblem({ code: 'flow_state_expired' }), 'expired');
  assert.equal(L.callbackProblem({ code: 'pkce_code_verifier_not_found', name: 'AuthPKCECodeVerifierMissingError' }), 'other_device');
  assert.equal(L.callbackProblem({ name: 'AuthRetryableFetchError' }), 'offline');
  assert.equal(L.callbackProblem({ code: 'flow_state_not_found' }), 'invalid');
  assert.equal(L.callbackProblem(null), 'invalid');
});

test('Callback route: loading state, single exchange, waits for the session, then app (setup or return screen); errors offer Back to login', () => {
  const page = read('src/app/auth/callback.tsx');
  assert.match(page, /exchangeCodeForSession\(action\.code, action\.flowId \? \{ flowId: action\.flowId \} : undefined\)/);
  assert.match(page, /verifyOtp\(\{ token_hash: action\.tokenHash, type: action\.type \}\)/);
  assert.match(page, /<LoopLoader size=\{44\} label=\{tr\('Confirming your email…'\)\} \/>/);
  assert.match(page, /if \(!done \|\| !session\) return;/, 'navigates only after AuthProvider has the session');
  assert.match(page, /takeReturnTo\(\)\.then\(to => \{ if \(active\) router\.replace\(\(to \?\? '\/'\)/);
  assert.match(page, /started\.current === attempt/, 'a single-use code is exchanged once per attempt');
  assert.match(page, /tr\('Back to login'\)/); assert.match(page, /router\.replace\('\/login'\)/);
  for (const k of ['expired', 'invalid', 'other_device', 'offline']) assert.match(page, new RegExp(`${k}: \\{ title: '`));
  // Reachable signed out (outside both guards) and not a guarded screen.
  const layout = read('src/app/_layout.tsx');
  assert.match(layout, /<\/Stack\.Protected>\s*\{\/\*[^]*?\*\/\}\s*<Stack\.Screen name="p" \/>\s*\{\/\*[^]*?\*\/\}\s*<Stack\.Screen name="auth\/callback"/);
  // New accounts reach profile setup through SetupGate once on the (tabs) screens.
  assert.match(read('src/features/profile/setup-gate.tsx'), /firstSegment !== '\(tabs\)'/);
});

test('Resend cooldown: 60 s after sign-up or a resend, counts down in whole seconds', () => {
  assert.equal(L.RESEND_COOLDOWN_SECONDS, 60);
  assert.equal(L.resendSecondsLeft(null, 1000), 0);
  assert.equal(L.resendSecondsLeft(0, 0), 60);
  assert.equal(L.resendSecondsLeft(0, 1), 60);
  assert.equal(L.resendSecondsLeft(0, 59_001), 1);
  assert.equal(L.resendSecondsLeft(0, 60_000), 0);
  assert.equal(L.resendSecondsLeft(0, 90_000), 0);
  const resend = read('src/components/auth/resend-email.tsx');
  assert.match(resend, /if \(sending\.current \|\| secondsLeft > 0\) return;/);
  assert.match(resend, /disabled=\{secondsLeft > 0\}/);
  assert.match(resend, /tr\('Resend in \{seconds\} s', \{ seconds: secondsLeft \}\)/);
  assert.match(resend, /<CheckInbox|export function CheckInbox/);
  assert.match(resend, /spam or junk folder/);
  // Sign-up starts the cooldown (an e-mail was just sent); log-in with an unconfirmed address offers a resend.
  const form = read('src/components/auth/auth-form.tsx');
  assert.match(form, /setInbox\(\{ email: credentials\.email, sentAt: Date\.now\(\) \}\)/);
  assert.match(form, /if \(!register && isUnconfirmedEmail\(failure\)\) setUnconfirmed\(true\);/);
  assert.match(form, /<ResendEmail email=\{email\} sentAt=\{null\} label=\{tr\('Resend confirmation email'\)\} \/>/);
});

test('Return to the guest\'s screen: only safe in-app paths, never auth/setup/share pages or other sites', () => {
  for (const ok of ['/', '/health', '/health-passport', '/appointment-prep?id=0f0f0f0f-0000-4000-8000-000000000000', '/nearby']) assert.equal(L.safeReturnTo(ok), ok);
  for (const bad of ['//evil.example', 'https://evil.example', 'javascript:alert(1)', '/\\evil', '/login', '/register', '/welcome', '/auth/callback', '/setup', '/p', '/p#token', '', null, 42, '/x'.repeat(200)])
    assert.equal(L.safeReturnTo(bad), null, String(bad));
});
