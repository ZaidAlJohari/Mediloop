// Owner-side share link operations (RLS owner-only; token returned once by the RPC).
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/types/database';
import { isMissingFeature } from '@/lib/missing-feature';
import { tr } from '@/i18n';
import type { ExpiryHours, Share, ShareSection } from './share-model';

export class SharingUnavailable extends Error { constructor() { super('sharing_unavailable'); } }
const fail = (error: unknown, message: string): never => { if (isMissingFeature(error)) throw new SharingUnavailable(); throw new Error(message); };
export function createShareService(userId: string, db: SupabaseClient<Database>) {
  return {
    async list(): Promise<Share[]> {
      const { data, error } = await db.from('passport_shares').select('id,sections,expires_at,revoked_at,created_at,view_count,last_viewed_at')
        .eq('user_id', userId).order('created_at', { ascending: false }).limit(20);
      if (error) fail(error, tr('Share links could not load. Check your connection and try again.'));
      return (data ?? []) as Share[];
    },
    async create(sections: readonly ShareSection[], hours: ExpiryHours): Promise<{ token: string; expires_at: string }> {
      const { data, error } = await db.rpc('create_passport_share', { p_sections: [...sections], p_hours: hours });
      if (error) fail(error, tr('The share link could not be created. Try again.'));
      const r = data as { ok?: boolean; reason?: string; token?: string; expires_at?: string } | null;
      if (!r?.ok || typeof r.token !== 'string' || typeof r.expires_at !== 'string') {
        throw new Error(r?.reason === 'no_passport' ? tr('Save your Health Passport first.') : r?.reason === 'too_many_active'
          ? tr('You already have 10 active links. Revoke one first.') : tr('The share link could not be created. Try again.'));
      }
      return { token: r.token, expires_at: r.expires_at };
    },
    async revoke(id: string) {
      const { error } = await db.from('passport_shares').update({ revoked_at: new Date().toISOString() }).eq('id', id).eq('user_id', userId);
      if (error) fail(error, tr('The link could not be revoked. Try again.'));
    },
  };
}
