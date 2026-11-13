// Pure helpers for e-mail links, the resend cooldown and returning a guest to their screen
// (unit-tested in tests/auth-callback.test.mjs). No React, no Supabase, no Expo imports.

export const CALLBACK_PATH = 'auth/callback';
/** Web: this site's own callback page. Native: the app's deep link (mediloop://auth/callback, or exp:// in Expo Go). */
export function redirectUrlFor(platform: string, origin: string | undefined, createURL: (path: string) => string) {
  if (platform === 'web') return origin ? `${origin}/${CALLBACK_PATH}` : null;
  return createURL(CALLBACK_PATH);
}

type OtpType = 'signup' | 'email' | 'magiclink' | 'recovery' | 'invite' | 'email_change';
const OTP_TYPES: readonly string[] = ['signup', 'email', 'magiclink', 'recovery', 'invite', 'email_change'];
export type CallbackAction =
  | { kind: 'code'; code: string; flowId: string | null }
  | { kind: 'token_hash'; tokenHash: string; type: OtpType }
  | { kind: 'tokens'; accessToken: string; refreshToken: string; recovery: boolean }
  | { kind: 'error'; reason: CallbackProblem }
  | { kind: 'missing' };
export type CallbackProblem = 'expired' | 'invalid' | 'other_device' | 'offline' | 'server';

/** Query and fragment parameters of a URL (fragment wins: Supabase puts implicit-flow tokens and errors there). */
export function urlParams(url: string | null | undefined): Record<string, string> {
  if (!url) return {};
  const out: Record<string, string> = {};
  const hashAt = url.indexOf('#'), queryAt = url.indexOf('?');
  const query = queryAt >= 0 ? url.slice(queryAt + 1, hashAt > queryAt ? hashAt : undefined) : '';
  const hash = hashAt >= 0 ? url.slice(hashAt + 1) : '';
  for (const part of [query, hash]) for (const [k, v] of new URLSearchParams(part)) out[k] = v;
  return out;
}
const one = (v: unknown) => typeof v === 'string' ? v : Array.isArray(v) && typeof v[0] === 'string' ? v[0] : '';

/** What the confirmation link asks for: a PKCE code, a token hash, implicit tokens, or an error. */
export function readCallback(params: Record<string, unknown>): CallbackAction {
  const errorCode = one(params.error_code), error = one(params.error);
  if (errorCode || error) return { kind: 'error', reason: errorCode === 'otp_expired' || errorCode === 'flow_state_expired' ? 'expired' : 'invalid' };
  const code = one(params.code);
  if (code) return { kind: 'code', code, flowId: one(params.sb_flow_id) || null };
  const tokenHash = one(params.token_hash), type = one(params.type);
  if (tokenHash) return OTP_TYPES.includes(type) ? { kind: 'token_hash', tokenHash, type: type as OtpType } : { kind: 'error', reason: 'invalid' };
  const accessToken = one(params.access_token), refreshToken = one(params.refresh_token);
  if (accessToken && refreshToken) return { kind: 'tokens', accessToken, refreshToken, recovery: type === 'recovery' };
  return { kind: 'missing' };
}

/** Why exchanging the link failed, from a Supabase auth error. */
export function callbackProblem(error: unknown): CallbackProblem {
  const e = (error && typeof error === 'object' ? error : {}) as { code?: unknown; name?: unknown; status?: unknown };
  // Only a request that never got an answer is "offline"; supabase-js also uses AuthRetryableFetchError for 5xx.
  if ((e.name === 'AuthRetryableFetchError' && (e.status === 0 || e.status === undefined)) || e.name === 'TypeError' || e.name === 'AbortError') return 'offline';
  if (typeof e.status === 'number' && e.status >= 500) return 'server';
  if (e.code === 'pkce_code_verifier_not_found' || e.name === 'AuthPKCECodeVerifierMissingError') return 'other_device';
  if (e.code === 'otp_expired' || e.code === 'flow_state_expired') return 'expired';
  return 'invalid';
}

export const RESEND_COOLDOWN_SECONDS = 60;
/** Whole seconds until another confirmation e-mail may be sent (0 = now). */
export function resendSecondsLeft(lastSentAt: number | null, now: number, cooldown = RESEND_COOLDOWN_SECONDS) {
  if (lastSentAt === null) return 0;
  return Math.max(0, Math.ceil((lastSentAt + cooldown * 1000 - now) / 1000));
}

// A guest who taps "Create account" comes back to the screen they were on once signed in.
const NOT_RETURNABLE = /^\/(welcome|login|register|setup|p|auth)(\/|$|\?|#)/;
/** An in-app path to return to, or null if it is unsafe (other sites, schemes) or an auth/setup page. */
export function safeReturnTo(path: unknown): string | null {
  if (typeof path !== 'string' || path.length > 300 || !path.startsWith('/') || path.startsWith('//') || /[\\\s]|:/.test(path)) return null;
  if (NOT_RETURNABLE.test(path)) return null;
  return path;
}
