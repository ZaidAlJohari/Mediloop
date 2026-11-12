// Data access for Appointment Preparation, independent of the app's client (unit-tested with a fake).
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/types/database';
import { cleanText, isMissingFeature, LIMITS, prepFields, type BringItem, type Prep, type PrepCounts, type PrepFields, type Question } from './prep-model';
import { tr } from '@/i18n';

/** Thrown when the hosted database does not have the preparation tables yet. */
export class PrepUnavailable extends Error { constructor() { super('prep_unavailable'); } }
type Result<T> = { data: T; error: unknown };
function check<T>(r: Result<T>, message: string): T {
  if (r.error) { if (isMissingFeature(r.error)) throw new PrepUnavailable(); throw new Error(message); }
  return r.data;
}
const SAVE = tr('Your change was not confirmed saved. Check your connection and try again.');

export type PrepBundle = { prep: Prep | null; questions: Question[]; items: BringItem[] };
// Owner-only rows (RLS). Every query is also scoped to this user id.
export function createPrepService(userId: string, db: SupabaseClient<Database>) {
  return {
    async load(appointmentId: string): Promise<PrepBundle> {
      const [prep, questions, items] = await Promise.all([
        db.from('appointment_prep').select('*').eq('appointment_id', appointmentId).eq('user_id', userId).maybeSingle(),
        db.from('appointment_questions').select('*').eq('appointment_id', appointmentId).eq('user_id', userId).order('position').limit(LIMITS.list),
        db.from('appointment_bring_items').select('*').eq('appointment_id', appointmentId).eq('user_id', userId).order('position').limit(LIMITS.list),
      ]);
      const load = tr('Preparation could not load. Check your connection and try again.');
      return { prep: check(prep as Result<Prep | null>, load), questions: check(questions as Result<Question[]>, load) ?? [], items: check(items as Result<BringItem[]>, load) ?? [] };
    },
    /** Update the existing record, or create it the first time. */
    async savePrep(appointmentId: string, input: PrepFields, followUpId?: string | null) {
      const fields = { ...prepFields(input), ...(followUpId !== undefined ? { follow_up_appointment_id: followUpId } : {}) };
      const updated = check(await db.from('appointment_prep').update(fields).eq('appointment_id', appointmentId).eq('user_id', userId).select('*') as Result<Prep[]>, SAVE);
      if (updated?.length) return updated[0];
      return check(await db.from('appointment_prep').insert({ appointment_id: appointmentId, user_id: userId, ...fields }).select('*').single() as Result<Prep>, SAVE);
    },
    async addQuestion(appointmentId: string, body: string, position: number) {
      return check(await db.from('appointment_questions').insert({ appointment_id: appointmentId, user_id: userId, position, body: cleanText(body, LIMITS.question, true) }).select('*').single() as Result<Question>, SAVE);
    },
    async editQuestion(id: string, body: string) {
      check(await db.from('appointment_questions').update({ body: cleanText(body, LIMITS.question, true) }).eq('id', id).eq('user_id', userId) as Result<null>, SAVE);
    },
    async reorder(table: 'appointment_questions' | 'appointment_bring_items', rows: readonly { id: string; position: number }[]) {
      for (const r of rows) check(await db.from(table).update({ position: r.position }).eq('id', r.id).eq('user_id', userId) as Result<null>, SAVE);
    },
    async remove(table: 'appointment_questions' | 'appointment_bring_items', id: string) {
      check(await db.from(table).delete().eq('id', id).eq('user_id', userId) as Result<null>, SAVE);
    },
    async addItem(appointmentId: string, item: { label: string } | { documentId: string }, position: number) {
      const row = 'label' in item ? { label: cleanText(item.label, LIMITS.item, true), document_id: null } : { label: null, document_id: item.documentId };
      return check(await db.from('appointment_bring_items').insert({ appointment_id: appointmentId, user_id: userId, position, ...row }).select('*').single() as Result<BringItem>, SAVE);
    },
    async setPacked(id: string, packed: boolean) {
      check(await db.from('appointment_bring_items').update({ packed }).eq('id', id).eq('user_id', userId) as Result<null>, SAVE);
    },
    /** Progress for several appointments at once. null = feature not available on this database yet. */
    async counts(appointmentIds: readonly string[]): Promise<Record<string, PrepCounts> | null> {
      const ids = [...new Set(appointmentIds)].slice(0, 50);
      if (!ids.length) return {};
      try {
        const [q, i, p] = await Promise.all([
          db.from('appointment_questions').select('appointment_id').eq('user_id', userId).in('appointment_id', ids).limit(2500),
          db.from('appointment_bring_items').select('appointment_id,packed').eq('user_id', userId).in('appointment_id', ids).limit(2500),
          db.from('appointment_prep').select('appointment_id,symptoms').eq('user_id', userId).in('appointment_id', ids),
        ]);
        const out: Record<string, PrepCounts> = Object.fromEntries(ids.map(id => [id, { questions: 0, documents: 0, packed: 0, symptoms: 0 }]));
        for (const r of check(q as Result<{ appointment_id: string }[]>, 'counts') ?? []) out[r.appointment_id].questions++;
        for (const r of check(i as Result<{ appointment_id: string; packed: boolean }[]>, 'counts') ?? []) { out[r.appointment_id].documents++; if (r.packed) out[r.appointment_id].packed++; }
        for (const r of check(p as Result<{ appointment_id: string; symptoms: string[] }[]>, 'counts') ?? []) out[r.appointment_id].symptoms = r.symptoms.length;
        return out;
      } catch (e) { if (e instanceof PrepUnavailable) return null; throw e; }
    },
  };
}
