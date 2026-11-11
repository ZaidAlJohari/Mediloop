export type AuthMode = 'login' | 'register';

export function validateCredentials(
  mode: AuthMode,
  email: string,
  password: string,
  confirmation = '',
): string | null {
  if (!email.trim()) return 'Enter your email address.';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
    return 'Enter a valid email address.';
  }
  if (!password) return 'Enter your password.';
  if (mode === 'register' && password.length < 8) {
    return 'Use a password with at least 8 characters.';
  }
  if (mode === 'register' && password !== confirmation) {
    return 'Your passwords do not match.';
  }
  return null;
}

export function authErrorMessage(error: unknown, mode: AuthMode | 'session' | 'signout'): string {
  const details = typeof error === 'object' && error !== null ? error : {};
  const code = 'code' in details ? details.code : undefined;
  const status = 'status' in details ? details.status : undefined;
  const name = 'name' in details ? details.name : undefined;

  if (name === 'SupabaseConfigurationError') {
    return 'Authentication is not configured. Please contact the app owner.';
  }
  if (name === 'AuthRetryableFetchError' || name === 'TypeError' || name === 'AbortError') {
    return 'Unable to connect. Check your internet connection and try again.';
  }
  if (status === 429 || code === 'over_request_rate_limit' || code === 'over_email_send_rate_limit') {
    return 'Too many attempts. Please wait a little before trying again.';
  }
  if (code === 'email_not_confirmed') {
    return 'Confirm your email using the message in your inbox, then log in.';
  }
  if (code === 'invalid_credentials') return 'The email or password is incorrect.';
  if (code === 'weak_password') return 'Choose a stronger password and try again.';
  if (code === 'signup_disabled') return 'Account registration is currently unavailable.';
  if (mode === 'register') return 'We could not create your account. Try again or log in if you already registered.';
  if (mode === 'signout') return 'We could not sign you out. Check your connection and try again.';
  if (mode === 'session') return 'We could not verify your session. Check your connection and retry.';
  return 'We could not log you in. Check your details and try again.';
}
