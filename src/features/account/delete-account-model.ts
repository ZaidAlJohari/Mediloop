// In-app account deletion: pure model (unit-tested). The server repeats every check.
export const CONFIRM_PHRASE = 'DELETE';
export const SUPPORT_EMAIL = 'mediloopuae@gmail.com';

/** Step 2 is enabled only when the person has typed DELETE (spaces and letter case ignored). */
export function confirmationMatches(input: string) {
  return input.trim().toUpperCase() === CONFIRM_PHRASE;
}

export type DeletionOutcome =
  | { ok: true }
  | { ok: false; reason: 'not_available' | 'rate_limited' | 'signed_out' | 'partial' | 'files_deleted_account_kept' | 'unreachable' };

/**
 * Map the delete-account response to an outcome. `status` 0 means no HTTP response (network).
 * A 404 without the function's own error body means the function is not deployed yet.
 */
export function deletionOutcome(status: number, body: unknown): DeletionOutcome {
  const b = body && typeof body === 'object' ? body as Record<string, unknown> : {};
  if (status === 200 && b.deleted === true) return { ok: true };
  switch (b.error) {
    case 'rate_limited': return { ok: false, reason: 'rate_limited' };
    case 'unauthorized': return { ok: false, reason: 'signed_out' };
    case 'storage_cleanup_failed': return { ok: false, reason: 'partial' };
    case 'account_delete_failed': return { ok: false, reason: 'files_deleted_account_kept' };
  }
  if (status === 404) return { ok: false, reason: 'not_available' };
  return { ok: false, reason: 'unreachable' };
}
