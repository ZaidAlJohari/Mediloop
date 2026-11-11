import assert from 'node:assert/strict';
import test from 'node:test';
import { loadTypeScript } from './load-typescript.mjs';
const { authErrorMessage, validateCredentials } = await loadTypeScript(new URL('../src/features/auth/validation.ts', import.meta.url));

test('requires a valid email and a nonempty password', () => {
  assert.equal(validateCredentials('login', '', 'password'), 'Enter your email address.');
  for (const email of ['missing-domain', 'name@', 'a b@example.com']) {
    assert.equal(validateCredentials('login', email, 'password'), 'Enter a valid email address.');
  }
  assert.equal(validateCredentials('login', 'user@example.com', ''), 'Enter your password.');
});
test('registration enforces password length and matching confirmation', () => {
  assert.equal(validateCredentials('register', 'user@example.com', 'short', 'short'), 'Use a password with at least 8 characters.');
  assert.equal(validateCredentials('register', 'user@example.com', 'long-password', 'different'), 'Your passwords do not match.');
  assert.equal(validateCredentials('register', ' user@example.com ', 'long-password', 'long-password'), null);
});
test('login does not impose registration password length on existing accounts', () => {
  assert.equal(validateCredentials('login', 'user@example.com', 'short'), null);
});
test('password whitespace is not silently removed', () => {
  assert.equal(validateCredentials('register', 'user@example.com', ' password ', 'password'), 'Your passwords do not match.');
});
test('maps expected backend failures without exposing backend messages', () => {
  assert.equal(authErrorMessage({code:'invalid_credentials'}, 'login'), 'The email or password is incorrect.');
  assert.match(authErrorMessage({code:'email_not_confirmed'}, 'login'), /Confirm your email/);
  assert.match(authErrorMessage({status:429}, 'register'), /Too many attempts/);
  assert.match(authErrorMessage({name:'AuthRetryableFetchError'}, 'login'), /internet connection/);
  assert.match(authErrorMessage({code:'signup_disabled'}, 'register'), /unavailable/);
  assert.match(authErrorMessage({code:'weak_password'}, 'register'), /stronger password/);
  for (const mode of ['login','register','session','signout']) {
    assert.ok(!authErrorMessage({message:'PRIVATE_INTERNAL_DETAIL'}, mode).includes('PRIVATE_INTERNAL_DETAIL'));
  }
});
