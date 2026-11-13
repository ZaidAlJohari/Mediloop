import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadTypeScript } from './load-typescript.mjs';
const read = p => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const V = await loadTypeScript(new URL('../src/features/auth/validation.ts', import.meta.url));
const L = await loadTypeScript(new URL('../src/features/auth/auth-links.ts', import.meta.url));
const { AR } = await loadTypeScript(new URL('../src/i18n/ar.ts', import.meta.url));

test('Already-registered e-mail: a user with no identities means no e-mail was sent', () => {
  assert.equal(V.isExistingAccount({ id: 'x', identities: [] }), true);
  assert.equal(V.isExistingAccount({ id: 'x', identities: [{ provider: 'email' }] }), false);
  assert.equal(V.isExistingAccount({ id: 'x' }), false);           // unknown shape: not assumed
  assert.equal(V.isExistingAccount({ id: 'x', identities: null }), false);
  assert.equal(V.isExistingAccount(null), false);
  const form = read('src/components/auth/auth-form.tsx');
  // Checked before "Check your inbox", which is never shown for an existing account.
  assert.match(form, /if \(isExistingAccount\(data\.user\)\) \{[^]*?setExisting\(credentials\.email\);[^]*?\} else if \(!data\.session\) \{\s+setInbox/);
  assert.match(form, /\{existing \? <View[^]*?tr\('This email already has an account\. Log in instead, or reset your password if you forgot it\.'\)/);
  assert.match(form, /tr\('Log in'\)[^\n]*router\.replace\(\{ pathname: '\/login', params: \{ email: existing \} \}\)/);
  assert.match(form, /tr\('Forgot password\?'\)[^\n]*router\.push\(\{ pathname: '\/forgot-password', params: \{ email: existing \} \}\)/);
  // /login pre-fills the address it was given.
  assert.match(form, /useState\(typeof params\.email === 'string' \? params\.email : ''\)/);
});

test('Forgot password: from the log-in screen, reset link back to /auth/callback, never reveals whether an account exists', () => {
  const form = read('src/components/auth/auth-form.tsx'), reset = read('src/components/auth/password-reset.tsx');
  assert.match(form, /\{!register && <Text accessibilityRole="link"[^\n]*router\.push\(\{ pathname: '\/forgot-password'[^\n]*\{tr\('Forgot password\?'\)\}<\/Text>\}/);
  assert.match(reset, /resetPasswordForEmail\(email\.trim\(\), \{ redirectTo: emailRedirectTo\(\) \}\)/);
  assert.match(reset, /RESET_SENT = 'If an account exists for \{email\}, we’ve sent a reset link\./);
  // The same notice for every accepted request; only real failures (network, rate limit, sending) show an error.
  assert.match(reset, /if \(authError\) throw authError;\n\s+markSent\(\);\n\s+setSentTo\(email\.trim\(\)\);/);
  assert.doesNotMatch(reset, /user_not_found|not registered|no account/i);
  assert.match(reset, /disabled=\{secondsLeft > 0\}/, 'same 60 s cooldown as the confirmation e-mail');
  const layout = read('src/app/_layout.tsx');
  assert.match(layout, /<Stack\.Protected guard=\{!auth\.session\} redirectTo="\/">[^]*?<Stack\.Screen name="forgot-password" \/>[^]*?<\/Stack\.Protected>/);
});

test('Reset link → /auth/callback → "Set a new password" (updateUser), with an expired state when the link did not sign in', () => {
  const page = read('src/app/auth/callback.tsx');
  assert.match(page, /recovery: \(data as \{ redirectType\?: string \| null \} \| null\)\?\.redirectType === 'recovery'/);
  assert.match(page, /recovery: action\.type === 'recovery'/);
  assert.match(page, /if \(done === 'reset'\) \{ router\.replace\('\/reset-password'\); return; \}/);
  assert.deepEqual(L.readCallback(L.urlParams('https://x/auth/callback#access_token=a&refresh_token=r&type=recovery')), { kind: 'tokens', accessToken: 'a', refreshToken: 'r', recovery: true });
  assert.deepEqual(L.readCallback({ token_hash: 'h', type: 'recovery' }), { kind: 'token_hash', tokenHash: 'h', type: 'recovery' });
  const reset = read('src/components/auth/password-reset.tsx');
  assert.match(reset, /const invalid = validateNewPassword\(password, confirmation\);/);
  assert.match(reset, /getSupabase\(\)\.auth\.updateUser\(\{ password \}\)/);
  assert.match(reset, /if \(!session\) return <AuthPage>[^]*?tr\('This reset link has expired'\)/);
  assert.match(read('src/app/_layout.tsx'), /<Stack\.Screen name="reset-password" options=\{\{ gestureEnabled: false \}\} \/>\n\s+<\/Stack>/, 'outside both guards');
  assert.equal(V.validateNewPassword('short', 'short'), 'Use a password with at least 8 characters.');
  assert.equal(V.validateNewPassword('long-enough', 'different!'), 'Your passwords do not match.');
  assert.equal(V.validateNewPassword('long-enough', 'long-enough'), null);
  assert.equal(V.authErrorMessage({ code: 'same_password', status: 422 }, 'update_password'), 'Choose a password different from your current one.');
  assert.equal(V.authErrorMessage({ name: 'AuthSessionMissingError', status: 400 }, 'update_password'), 'This reset link has expired. Request a new one.');
});

test('Auth errors: sending failures, rate limits and server trouble are not "Unable to connect"', () => {
  // supabase-js turns Supabase's 500 "Error sending confirmation email" into AuthRetryableFetchError(status 500).
  const sending = { name: 'AuthRetryableFetchError', status: 500, message: 'Error sending confirmation email' };
  assert.equal(V.authErrorMessage(sending, 'register'), 'We couldn’t send the confirmation email. Please try again in a few minutes.');
  assert.equal(V.authErrorMessage(sending, 'resend'), 'We couldn’t send the confirmation email. Please try again in a few minutes.');
  assert.equal(V.authErrorMessage({ name: 'AuthApiError', status: 500, message: 'Error sending recovery email' }, 'reset'), 'We couldn’t send the reset email. Please try again in a few minutes.');
  for (const limited of [{ status: 429 }, { code: 'over_email_send_rate_limit', status: 429 }, { code: 'over_request_rate_limit' }])
    for (const mode of ['register', 'login', 'resend', 'reset']) assert.equal(V.authErrorMessage(limited, mode), 'Too many attempts. Please wait a few minutes.');
  assert.equal(V.authErrorMessage({ name: 'AuthRetryableFetchError', status: 503, message: 'Service Unavailable' }, 'login'), 'The sign-in service is having trouble. Please try again in a few minutes.');
  assert.equal(V.authErrorMessage({ name: 'AuthApiError', status: 500, message: 'Database error saving new user' }, 'register'), 'The sign-in service is having trouble. Please try again in a few minutes.');
  // Only a request that never got an answer is a connection problem.
  for (const offline of [{ name: 'AuthRetryableFetchError', status: 0, message: 'Failed to fetch' }, { name: 'AuthRetryableFetchError' }, { name: 'TypeError' }, { name: 'AbortError' }])
    assert.equal(V.authErrorMessage(offline, 'register'), 'Unable to connect. Check your internet connection and try again.', JSON.stringify(offline));
  assert.equal(L.callbackProblem({ name: 'AuthRetryableFetchError', status: 0 }), 'offline');
  assert.equal(L.callbackProblem({ name: 'AuthRetryableFetchError', status: 502 }), 'server');
  assert.equal(L.callbackProblem({ name: 'AuthApiError', status: 500 }), 'server');
});

test('Every new auth string has Arabic', () => {
  for (const key of ['This email already has an account. Log in instead, or reset your password if you forgot it.', 'Log in', 'Forgot password?', 'Reset your password',
    'If an account exists for {email}, we’ve sent a reset link. Check your spam folder too, and open the link on this device.', 'Send reset link', 'Send again',
    'Set a new password', 'New password', 'Confirm new password', 'Save new password', 'Password updated', 'This reset link has expired',
    'We couldn’t send the confirmation email. Please try again in a few minutes.', 'We couldn’t send the reset email. Please try again in a few minutes.',
    'Too many attempts. Please wait a few minutes.', 'The sign-in service is having trouble. Please try again in a few minutes.', 'Please try again shortly']) {
    assert.ok(AR[key] && /[؀-ۿ]/.test(AR[key]), key);
    for (const ph of key.match(/\{\w+\}/g) ?? []) assert.ok(AR[key].includes(ph), `${key}: ${ph}`);
  }
});
