// delete-account: permanently deletes the CALLER's account (App Store guideline 5.1.1(v)).
// verify_jwt is off, as for medi-ai: the handler checks the caller itself.
// 1. POST with "Authorization: Bearer <user JWT>" and exactly {"confirm":"DELETE"}.
// 2. The JWT is verified by Supabase Auth (/auth/v1/user); anonymous users are refused.
// 3. One attempt is reserved AS THE CALLER (reserve_account_deletion: 3 per user per hour).
// 4. The caller's Vault metadata rows are purged (account_deletion_purge_vault_records, service role):
//    the Vault keeps them as tombstones and its delete guard blocks the account cascade otherwise.
//    Without rows, the Storage policy also refuses any new upload for this user.
// 5. Every Medical Vault object under "<user id>/" is deleted with the secret key, and the folder is
//    listed again to confirm it is empty. Only paths starting with the caller's own id are touched.
// 6. Only then is the auth user deleted; ON DELETE CASCADE removes all the rows the account owns.
//    If any step fails, the account is NOT deleted and the caller can retry.
// Secrets (SUPABASE_SECRET_KEYS) stay on the server. Nothing is logged; errors are generic codes.
export type Deps = { env: (name: string) => string | undefined; fetch: typeof fetch };
export const BUCKET = 'medical-vault';
export const CONFIRM_PHRASE = 'DELETE';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const PAGE = 1000, MAX_OBJECTS = 10000, MAX_LISTS = 2000, DELETE_BATCH = 100, MAX_DEPTH = 4;
const HEADERS = {
  'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Cache-Control': 'no-store',
};
class Fail extends Error { constructor(public status: number, public code: string) { super(code); } }
const reply = (body: unknown, status = 200) => Response.json(body, { status, headers: HEADERS });

/** Modern Edge runtime key variables are JSON maps keyed by name; only the "default" key is used. */
export function serverKey(raw: string | undefined, kind: 'publishable' | 'secret') {
  try {
    const key = (JSON.parse(raw || '') as Record<string, unknown>).default;
    if (typeof key === 'string' && new RegExp('^sb_' + kind + '_[A-Za-z0-9_-]+$').test(key)) return key;
  } catch { /* fall through */ }
  throw new Fail(503, 'unavailable');
}
/** True only for a path inside the caller's own Vault folder (no traversal, no other users). */
export function ownPath(userId: string, path: string) {
  return path.startsWith(userId + '/') && !path.split('/').some(part => part === '' || part === '.' || part === '..');
}
async function readConfirmation(request: Request) {
  if (!request.headers.get('content-type')?.toLowerCase().startsWith('application/json')) throw new Fail(415, 'json_required');
  const text = await request.text();
  if (text.length > 1024) throw new Fail(413, 'request_too_large');
  let body: unknown;
  try { body = JSON.parse(text); } catch { throw new Fail(400, 'confirmation_required'); }
  const keys = body && typeof body === 'object' && !Array.isArray(body) ? Object.keys(body) : null;
  if (!keys || keys.length !== 1 || (body as Record<string, unknown>).confirm !== CONFIRM_PHRASE) throw new Fail(400, 'confirmation_required');
}

export function createHandler(deps: Deps) {
  return async (request: Request): Promise<Response> => {
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: HEADERS });
    if (request.method !== 'POST') return reply({ error: 'method_not_allowed' }, 405);
    try {
      const authorization = request.headers.get('authorization');
      if (!authorization || !/^Bearer \S+$/i.test(authorization)) throw new Fail(401, 'unauthorized');
      const base = deps.env('SUPABASE_URL')?.replace(/\/$/, '');
      if (!base) throw new Fail(503, 'unavailable');
      const publishable = serverKey(deps.env('SUPABASE_PUBLISHABLE_KEYS'), 'publishable');
      const secret = serverKey(deps.env('SUPABASE_SECRET_KEYS'), 'secret');
      const overall = AbortSignal.timeout(60000);
      const call = (path: string, init: RequestInit = {}) =>
        deps.fetch(base + path, { ...init, signal: AbortSignal.any([overall, AbortSignal.timeout(10000)]) });
      const asCaller = { apikey: publishable, Authorization: authorization, 'Content-Type': 'application/json' };
      const asServer = { apikey: secret, 'Content-Type': 'application/json' };

      // 2. Who is calling (Supabase Auth verifies the JWT and that the session still exists).
      const auth = await call('/auth/v1/user', { headers: asCaller });
      if (auth.status === 401 || auth.status === 403) throw new Fail(401, 'unauthorized');
      if (!auth.ok) throw new Fail(503, 'unavailable');
      const user = await auth.json() as { id?: unknown; is_anonymous?: unknown };
      if (typeof user.id !== 'string' || !UUID.test(user.id) || user.is_anonymous === true) throw new Fail(401, 'unauthorized');
      const userId = user.id.toLowerCase();
      await readConfirmation(request);

      // 3. Rate limit, counted as the caller before anything is deleted.
      const reserve = await call('/rest/v1/rpc/reserve_account_deletion', { method: 'POST', headers: asCaller, body: '{}' });
      if (!reserve.ok) throw new Fail(503, 'unavailable');
      const reservation = await reserve.json() as { allowed?: unknown; reason?: unknown };
      if (reservation.allowed !== true) throw reservation.reason === 'rate_limited' ? new Fail(429, 'rate_limited') : new Fail(401, 'unauthorized');

      // 4-5. Vault rows and files: every object under "<user id>/", plus any path recorded in medical_documents.
      let lists = 0;
      /** One folder level (paged until an empty page: the server may cap a page below the limit). */
      const listFolder = async (prefix: string) => {
        const entries: { name: string; folder: boolean }[] = [];
        for (let offset = 0; ;) {
          if (++lists > MAX_LISTS) throw new Fail(503, 'storage_cleanup_failed');
          const response = await call('/storage/v1/object/list/' + BUCKET, { method: 'POST', headers: asServer,
            body: JSON.stringify({ prefix, limit: PAGE, offset, sortBy: { column: 'name', order: 'asc' } }) });
          const body = await response.json().catch(() => null) as unknown;
          if (!response.ok) {
            // No bucket means no Vault files were ever stored.
            if (/bucket not found/i.test(JSON.stringify(body ?? ''))) return entries;
            throw new Fail(503, 'storage_cleanup_failed');
          }
          if (!Array.isArray(body)) throw new Fail(503, 'storage_cleanup_failed');
          if (body.length === 0) return entries;
          for (const item of body as { name?: unknown; id?: unknown }[]) {
            if (typeof item?.name === 'string' && item.name) entries.push({ name: item.name, folder: item.id === null || item.id === undefined });
          }
          offset += body.length;
          if (entries.length > MAX_OBJECTS) throw new Fail(503, 'storage_cleanup_failed');
        }
      };
      /** Every file under "<user id>/" (Vault layout: <user id>/<document id>/original.<ext>), 8 folders at a time. */
      const listAll = async () => {
        const files: string[] = [];
        let level = [userId];
        for (let depth = 1; level.length; depth++) {
          if (depth > MAX_DEPTH) throw new Fail(503, 'storage_cleanup_failed');
          const next: string[] = [];
          for (let i = 0; i < level.length; i += 8) {
            const results = await Promise.all(level.slice(i, i + 8).map(async prefix => ({ prefix, entries: await listFolder(prefix) })));
            for (const { prefix, entries } of results) for (const e of entries) (e.folder ? next : files).push(prefix + '/' + e.name);
            if (files.length > MAX_OBJECTS) throw new Fail(503, 'storage_cleanup_failed');
          }
          level = next;
        }
        return files;
      };
      // Read the recorded paths, then purge the rows (blocks new uploads), then list Storage itself.
      const recorded = await call('/rest/v1/medical_documents?' + new URLSearchParams({ select: 'object_path', user_id: 'eq.' + userId }), { headers: asServer });
      if (!recorded.ok) throw new Fail(503, 'storage_cleanup_failed');
      const rows = await recorded.json() as { object_path?: unknown }[];
      const purge = await call('/rest/v1/rpc/account_deletion_purge_vault_records', { method: 'POST', headers: asServer, body: JSON.stringify({ p_user: userId }) });
      if (!purge.ok) throw new Fail(503, 'storage_cleanup_failed');
      const paths = new Set(await listAll());
      for (const row of Array.isArray(rows) ? rows : []) if (typeof row?.object_path === 'string') paths.add(row.object_path);
      const own = [...paths].filter(p => ownPath(userId, p)).sort();
      for (let i = 0; i < own.length; i += DELETE_BATCH) {
        const removed = await call('/storage/v1/object/' + BUCKET, { method: 'DELETE', headers: asServer,
          body: JSON.stringify({ prefixes: own.slice(i, i + DELETE_BATCH) }) });
        if (!removed.ok) throw new Fail(503, 'storage_cleanup_failed');
      }
      // Folders exist only while they hold objects, so an empty top level means nothing is left.
      lists = 0;
      if ((await listFolder(userId)).length > 0) throw new Fail(503, 'storage_cleanup_failed');

      // 6. The account itself; cascades remove every row it owns.
      const deleted = await call('/auth/v1/admin/users/' + userId, { method: 'DELETE', headers: asServer, body: JSON.stringify({ should_soft_delete: false }) });
      if (!deleted.ok && deleted.status !== 404) throw new Fail(503, 'account_delete_failed');
      return reply({ deleted: true, files_deleted: own.length });
    } catch (error) {
      const f = error instanceof Fail ? error : new Fail(503, 'unavailable');
      return reply({ error: f.code }, f.status);
    }
  };
}
