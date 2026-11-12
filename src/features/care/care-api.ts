// Care Circle client calls. All reads/writes go through the server functions (security definer)
// that check an active membership and scope on every call; tables are not written directly.
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/types/database';
import { isMissingFeature } from '@/lib/missing-feature';
import { tr } from '@/i18n';

export const CARE_SCOPES = ['appointments', 'passport'] as const;
export type CareScope = typeof CARE_SCOPES[number];
export const SCOPE_LABELS = { appointments: 'Upcoming appointments', passport: 'Health Passport' } as const satisfies Record<CareScope, string>;
export const CODE_PATTERN = /^[A-Za-z0-9_-]{22}$/;
export type Member = { id: string; member_name: string | null; member_email_masked: string | null; identity_confirmed: boolean; scopes: CareScope[]; status: string; created_at: string };
export type SharedWithMe = { id: string; owner_id: string; owner_name: string | null; scopes: CareScope[] };
export type CareAppointment = { provider: string; specialty: string; facility: string; starts_at: string };
export class CareUnavailable extends Error { constructor() { super('care_unavailable'); } }

type Rpc = (fn: string, args?: Record<string, unknown>) => PromiseLike<{ data: unknown; error: unknown }>;
export function createCareService(db: SupabaseClient<Database>) {
  const rpc = db.rpc.bind(db) as unknown as Rpc;
  async function call<T>(fn: string, args: Record<string, unknown> | undefined, message: string): Promise<T> {
    const { data, error } = await rpc(fn, args);
    if (error) { if (isMissingFeature(error)) throw new CareUnavailable(); throw new Error(message); }
    return data as T;
  }
  const LOAD = tr('Care Circle could not load. Check your connection and try again.'), SAVE = tr('That change was not confirmed. Try again.');
  return {
    members: () => call<Member[]>('care_my_members', undefined, LOAD).then(r => r ?? []),
    sharedWithMe: () => call<SharedWithMe[]>('care_shared_with_me', undefined, LOAD).then(r => r ?? []),
    async invite(hours: 24 | 168) {
      const r = await call<{ ok?: boolean; code?: string; expires_at?: string; reason?: string }>('create_care_invite', { p_hours: hours }, SAVE);
      if (!r?.ok || !r.code || !CODE_PATTERN.test(r.code) || !r.expires_at) throw new Error(r?.reason === 'too_many_open' ? tr('You already have 5 open invites. Wait for them to be used or expire.') : SAVE);
      return { code: r.code, expires_at: r.expires_at };
    },
    async accept(code: string) {
      const clean = code.trim();
      if (!CODE_PATTERN.test(clean)) throw new Error(tr('That code is not valid. Check it and try again.'));
      const r = await call<{ ok?: boolean; reason?: string; owner_name?: string | null }>('accept_care_invite', { p_code: clean }, SAVE);
      if (!r?.ok) throw new Error(r?.reason === 'own_invite' ? tr('This is your own invite. Send it to the person you trust.') : tr('That code is not valid, was already used, or has expired.'));
      return { ownerName: r.owner_name ?? null };
    },
    setScopes: (id: string, scopes: readonly CareScope[]) => call<boolean>('set_care_scopes', { p_membership: id, p_scopes: [...scopes] }, SAVE),
    /** Owner confirms they recognise the member; required before any view can be shared. */
    confirm: (id: string) => call<boolean>('confirm_care_member', { p_membership: id }, SAVE),
    revoke: (id: string) => call<boolean>('revoke_care_member', { p_membership: id }, SAVE),
    leave: (id: string) => call<boolean>('leave_care_circle', { p_membership: id }, SAVE),
    appointments: (owner: string) => call<CareAppointment[]>('care_upcoming_appointments', { p_owner: owner }, LOAD).then(r => r ?? []),
    passport: (owner: string) => call<Record<string, unknown> | null>('care_passport', { p_owner: owner }, LOAD),
  };
}
