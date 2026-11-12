/**
 * The hosted database may not have the M7 tables yet (applied in a supervised session).
 * PostgREST reports a missing table as PGRST205 (or 42P01 from Postgres); screens treat those as
 * "not available yet" rather than an error.
 */
export function isMissingFeature(error: unknown) {
  if (!error || typeof error !== 'object') return false;
  const e = error as { code?: unknown; status?: unknown; message?: unknown };
  return e.code === 'PGRST205' || e.code === '42P01' || e.code === 'PGRST202' || e.status === 404
    || (typeof e.message === 'string' && /schema cache|does not exist/i.test(e.message));
}
