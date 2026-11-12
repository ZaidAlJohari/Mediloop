// Calls the delete-account Edge Function as the signed-in user (their JWT is attached by supabase-js).
import type { SupabaseClient } from '@supabase/supabase-js';
import { CONFIRM_PHRASE, deletionOutcome, type DeletionOutcome } from './delete-account-model';

type HttpResponse = { status: number; json: () => Promise<unknown> };
/** FunctionsHttpError carries the HTTP response in `context`; checked by shape, since on React Native
 *  the Response class may come from a different fetch implementation than the global one. */
function httpResponse(error: unknown): HttpResponse | null {
  const context = error && typeof error === 'object' ? (error as { context?: unknown }).context : null;
  const r = context && typeof context === 'object' ? context as Partial<HttpResponse> : null;
  return r && typeof r.status === 'number' && typeof r.json === 'function' ? r as HttpResponse : null;
}

export async function requestAccountDeletion(db: Pick<SupabaseClient, 'functions'>): Promise<DeletionOutcome> {
  try {
    const { data, error } = await db.functions.invoke('delete-account', { body: { confirm: CONFIRM_PHRASE } });
    if (!error) return deletionOutcome(200, data);
    const response = httpResponse(error);
    if (!response) return deletionOutcome(0, null);
    let body: unknown = null;
    try { body = await response.json(); } catch { body = null; }
    return deletionOutcome(response.status, body);
  } catch {
    return deletionOutcome(0, null);
  }
}
