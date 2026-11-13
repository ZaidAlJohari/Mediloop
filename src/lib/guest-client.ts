// Guest mode ("Look around without an account"): a local stand-in for the Supabase client used by the
// data services. It never touches the network and never invents data:
//  * reads answer with nothing (empty lists, no row), so every screen shows its real empty state;
//  * writes, RPCs, Edge Functions (Medi AI) and Storage (Vault) are refused with a GuestModeError and
//    report onBlocked(), which opens the "Create a free account" sheet as a safety net.
// The internal guest id only satisfies the services' "is this the same user?" checks; it is never shown.
// Pure (no imports) so it is unit-tested in tests/auth-guest.test.mjs.
export const GUEST_USER_ID = '00000000-0000-4000-8000-00000000c0de';
export class GuestModeError extends Error {
  code = 'guest_mode';
  constructor() { super('Create a free account to use this.'); this.name = 'GuestModeError'; }
}
type Result = { data: unknown; error: unknown; count?: number | null; status?: number };

function builder(kind: 'read' | 'write', onBlocked: () => void, head = false) {
  let shape: 'list' | 'maybe' | 'single' = 'list';
  const result = (): Result => {
    if (kind === 'write') { onBlocked(); return { data: null, error: new GuestModeError(), status: 403 }; }
    if (shape === 'maybe') return { data: null, error: null, status: 200 };
    if (shape === 'single') return { data: null, error: { code: 'PGRST116', message: 'No rows (guest preview)' }, status: 406 };
    return { data: head ? null : [], error: null, count: 0, status: 200 };
  };
  const proxy: unknown = new Proxy(() => {}, {
    get(_target, prop) {
      if (prop === 'then') return (resolve: (r: Result) => unknown, reject?: (e: unknown) => unknown) => Promise.resolve(result()).then(resolve, reject);
      if (prop === 'maybeSingle') return () => { shape = 'maybe'; return proxy; };
      if (prop === 'single') return () => { shape = 'single'; return proxy; };
      if (prop === 'insert' || prop === 'update' || prop === 'upsert' || prop === 'delete') return () => { kind = 'write'; return proxy; };
      if (prop === 'select') return (_cols?: string, options?: { head?: boolean }) => { if (options?.head) head = true; return proxy; };
      return () => proxy;   // eq, order, limit, range, in, abortSignal, ...: chainable, no effect
    },
  });
  return proxy;
}

export function createGuestClient(onBlocked: () => void) {
  const refuse = async () => { onBlocked(); return { data: null, error: new GuestModeError() }; };
  const user = { id: GUEST_USER_ID, is_anonymous: true, app_metadata: {}, user_metadata: {}, aud: 'guest', created_at: '' };
  return {
    from: () => builder('read', onBlocked),
    rpc: refuse,
    functions: { invoke: refuse },
    storage: { from: () => new Proxy({}, { get: () => refuse }) },
    auth: {
      getUser: async () => ({ data: { user }, error: null }),
      getSession: async () => ({ data: { session: { user, access_token: '', refresh_token: '' } }, error: null }),
    },
  };
}
