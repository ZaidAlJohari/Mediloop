import { tr } from '@/i18n';
export type AuthMode = 'login' | 'register';
export type AuthAction = AuthMode | 'session' | 'signout' | 'resend' | 'reset' | 'update_password';

export function validateEmail(email: string): string | null {
  if (!email.trim()) return tr('Enter your email address.');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return tr('Enter a valid email address.');
  return null;
}
/** Same rule as sign-up: at least 8 characters, typed twice. */
export function validateNewPassword(password: string, confirmation: string): string | null {
  if (password.length < 8) return tr('Use a password with at least 8 characters.');
  if (password !== confirmation) return tr('Your passwords do not match.');
  return null;
}

export function validateCredentials(
  mode: AuthMode,
  email: string,
  password: string,
  confirmation = '',
): string | null {
  if (!email.trim()) return tr('Enter your email address.');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
    return tr('Enter a valid email address.');
  }
  if (!password) return tr('Enter your password.');
  if (mode === 'register' && password.length < 8) {
    return tr('Use a password with at least 8 characters.');
  }
  if (mode === 'register' && password !== confirmation) {
    return tr('Your passwords do not match.');
  }
  return null;
}

export function authErrorMessage(error: unknown, mode: AuthAction): string {
  const details = typeof error === 'object' && error !== null ? error : {};
  const code = 'code' in details ? details.code : undefined;
  const status = 'status' in details ? details.status : undefined;
  const name = 'name' in details ? details.name : undefined;
  const message = 'message' in details && typeof details.message === 'string' ? details.message : '';

  if (name === 'SupabaseConfigurationError') {
    return tr('Authentication is not configured. Please contact the app owner.');
  }
  // supabase-js reports real network failures as AuthRetryableFetchError with status 0, but also
  // server answers 500–530 (e.g. 500 "Error sending confirmation email") with the same name.
  if ((name === 'AuthRetryableFetchError' && (status === 0 || status === undefined)) || name === 'TypeError' || name === 'AbortError') {
    return tr('Unable to connect. Check your internet connection and try again.');
  }
  if (status === 429 || code === 'over_request_rate_limit' || code === 'over_email_send_rate_limit') {
    return tr('Too many attempts. Please wait a few minutes.');
  }
  if (/error sending .*email/i.test(message) || code === 'email_send_failed') {
    return mode === 'reset' ? tr('We couldn’t send the reset email. Please try again in a few minutes.')
      : tr('We couldn’t send the confirmation email. Please try again in a few minutes.');
  }
  if (typeof status === 'number' && status >= 500) {
    return tr('The sign-in service is having trouble. Please try again in a few minutes.');
  }
  if (code === 'email_not_confirmed') {
    return tr('Your email is not confirmed yet. Open the link we sent you, or send a new one below.');
  }
  if (code === 'invalid_credentials') return tr('The email or password is incorrect.');
  if (code === 'weak_password') return tr('Choose a stronger password and try again.');
  if (code === 'same_password') return tr('Choose a password different from your current one.');
  if (mode === 'update_password' && (code === 'session_not_found' || code === 'session_expired' || name === 'AuthSessionMissingError')) return tr('This reset link has expired. Request a new one.');
  if (code === 'signup_disabled') return tr('Account registration is currently unavailable.');
  if (mode === 'register') return tr('We could not create your account. Try again or log in if you already registered.');
  if (mode === 'reset') return tr('The reset email could not be sent. Check your connection and try again.');
  if (mode === 'update_password') return tr('Your new password could not be saved. Try again.');
  if (mode === 'resend') return tr('The email could not be sent. Check your connection and try again.');
  if (mode === 'signout') return tr('We could not sign you out. Check your connection and try again.');
  if (mode === 'session') return tr('We could not verify your session. Check your connection and retry.');
  return tr('We could not log you in. Check your details and try again.');
}

/** Log-in failed because the address was never confirmed (offer to resend the e-mail). */
export function isUnconfirmedEmail(error: unknown) {
  return typeof error === 'object' && error !== null && 'code' in error && (error as { code?: unknown }).code === 'email_not_confirmed';
}

/** Sign-up "succeeded" for an address that already has an account: Supabase returns a user with no
 *  identities and sends no e-mail (when e-mail confirmation is on). */
export function isExistingAccount(user: { identities?: unknown[] | null } | null | undefined) {
  return !!user && Array.isArray(user.identities) && user.identities.length === 0;
}
