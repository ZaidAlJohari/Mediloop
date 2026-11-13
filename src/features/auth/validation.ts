import { tr } from '@/i18n';
export type AuthMode = 'login' | 'register';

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

export function authErrorMessage(error: unknown, mode: AuthMode | 'session' | 'signout' | 'resend'): string {
  const details = typeof error === 'object' && error !== null ? error : {};
  const code = 'code' in details ? details.code : undefined;
  const status = 'status' in details ? details.status : undefined;
  const name = 'name' in details ? details.name : undefined;

  if (name === 'SupabaseConfigurationError') {
    return tr('Authentication is not configured. Please contact the app owner.');
  }
  if (name === 'AuthRetryableFetchError' || name === 'TypeError' || name === 'AbortError') {
    return tr('Unable to connect. Check your internet connection and try again.');
  }
  if (status === 429 || code === 'over_request_rate_limit' || code === 'over_email_send_rate_limit') {
    return tr('Too many attempts. Please wait a little before trying again.');
  }
  if (code === 'email_not_confirmed') {
    return tr('Your email is not confirmed yet. Open the link we sent you, or send a new one below.');
  }
  if (code === 'invalid_credentials') return tr('The email or password is incorrect.');
  if (code === 'weak_password') return tr('Choose a stronger password and try again.');
  if (code === 'signup_disabled') return tr('Account registration is currently unavailable.');
  if (mode === 'register') return tr('We could not create your account. Try again or log in if you already registered.');
  if (mode === 'resend') return tr('The email could not be sent. Check your connection and try again.');
  if (mode === 'signout') return tr('We could not sign you out. Check your connection and try again.');
  if (mode === 'session') return tr('We could not verify your session. Check your connection and retry.');
  return tr('We could not log you in. Check your details and try again.');
}

/** Log-in failed because the address was never confirmed (offer to resend the e-mail). */
export function isUnconfirmedEmail(error: unknown) {
  return typeof error === 'object' && error !== null && 'code' in error && (error as { code?: unknown }).code === 'email_not_confirmed';
}
