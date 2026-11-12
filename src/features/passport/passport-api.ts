// Data access for the Health Passport, independent of the app's client (unit-tested with a fake).
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/types/database';
import { isMissingFeature } from '@/lib/missing-feature';
import { passportFields, type Passport, type PassportDocument, type PassportFields, type Supports } from './passport-model';
import { tr } from '@/i18n';

/** Thrown when the hosted database does not have the passport tables yet. */
export class PassportUnavailable extends Error { constructor() { super('passport_unavailable'); } }
type Result<T> = { data: T; error: unknown };
function check<T>(r: Result<T>, message: string): T {
  if (r.error) { if (isMissingFeature(r.error)) throw new PassportUnavailable(); throw new Error(message); }
  return r.data;
}
const LOAD = tr('Your Health Passport could not load. Check your connection and try again.');
const SAVE = tr('Your Health Passport was not confirmed saved. Check your connection and try again.');

export function createPassportService(userId: string, db: SupabaseClient<Database>) {
  return {
    async load(): Promise<{ passport: Passport | null; documents: PassportDocument[] }> {
      const [p, d] = await Promise.all([
        db.from('health_passports').select('*').eq('user_id', userId).maybeSingle(),
        db.from('passport_documents').select('*').eq('user_id', userId).order('created_at').limit(60),
      ]);
      return { passport: check(p as Result<Passport | null>, LOAD), documents: check(d as Result<PassportDocument[]>, LOAD) ?? [] };
    },
    /** Update the existing passport, or create it the first time (no upsert over user_id). */
    async save(input: PassportFields): Promise<Passport> {
      const fields = passportFields(input);
      const updated = check(await db.from('health_passports').update(fields).eq('user_id', userId).select('*') as Result<Passport[]>, SAVE);
      if (updated?.length) return updated[0];
      return check(await db.from('health_passports').insert({ user_id: userId, ...fields }).select('*').single() as Result<Passport>, SAVE);
    },
    async link(documentId: string, supports: Supports): Promise<PassportDocument> {
      return check(await db.from('passport_documents').insert({ user_id: userId, document_id: documentId, supports }).select('*').single() as Result<PassportDocument>, SAVE);
    },
    async unlink(id: string) {
      check(await db.from('passport_documents').delete().eq('id', id).eq('user_id', userId) as Result<null>, SAVE);
    },
  };
}
