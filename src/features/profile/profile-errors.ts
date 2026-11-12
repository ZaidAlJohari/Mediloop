import { tr } from '@/i18n';
export class ProfileRequestError extends Error {}

export function profileErrorMessage(error: unknown, operation: 'load' | 'save') {
  if (error instanceof ProfileRequestError) return error.message;
  const name = error instanceof Error ? error.name : '';
  if (name === 'TypeError' || name === 'AbortError' || name === 'AuthRetryableFetchError') {
    return tr('Unable to connect. Check your internet connection and try again.');
  }
  return operation === 'load'
    ? tr('Your profile could not be loaded. Please try again.')
    : tr('Your changes could not be saved. Please retry; your entries are still here.');
}

export function reportProfileFailure(operation: 'load' | 'save', error: unknown) {
  if (!__DEV__) return;
  const details = typeof error === 'object' && error !== null ? error : {};
  // Only fixed metadata: never log backend messages, URLs, profile data, or sessions.
  const status = 'status' in details && typeof details.status === 'number' ? details.status : undefined;
  const code = 'code' in details && typeof details.code === 'string' && /^(?:[0-9A-Z]{5}|PGRST\d{3})$/.test(details.code)
    ? details.code : 'request_failed';
  console.warn('[MediLoop profile request]', { operation, status, code });
}
