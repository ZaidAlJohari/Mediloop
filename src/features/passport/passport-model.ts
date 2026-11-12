// Health Passport: pure model (unit-tested). Every value is entered by the owner; nothing is
// inferred, verified or interpreted by MediLoop. Validation mirrors the SQL checks in
// supabase/migrations/20261113000200_health_passport.sql.
import { tr, trValue } from '@/i18n';
export const BLOOD_GROUPS = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'] as const;
export type BloodGroup = typeof BLOOD_GROUPS[number];
export const SEVERITIES = ['mild', 'moderate', 'severe', 'unknown'] as const;
export type Severity = typeof SEVERITIES[number];
export type Allergy = { name: string; reaction?: string; severity?: Severity };
export type Medication = { name: string; dose?: string; how_often?: string };
export type Condition = { name: string; note?: string };
export type Contact = { name: string; relation?: string; phone: string };
export const SUPPORTS = ['blood_group', 'allergies', 'medications', 'conditions', 'general'] as const;
export type Supports = typeof SUPPORTS[number];
export type Passport = {
  user_id: string; blood_group: BloodGroup | null; allergies: Allergy[]; medications: Medication[]; conditions: Condition[];
  contacts: Contact[]; notes: string; created_at: string; updated_at: string;
};
export type PassportFields = Pick<Passport, 'blood_group' | 'allergies' | 'medications' | 'conditions' | 'contacts' | 'notes'>;
export type PassportDocument = { id: string; user_id: string; document_id: string; supports: Supports; created_at: string };
export const EMPTY_PASSPORT: PassportFields = { blood_group: null, allergies: [], medications: [], conditions: [], contacts: [], notes: '' };
export const MAX_ENTRIES = 30;

// Labels kept together so the card can be translated (Arabic) without touching layout code.
export const PASSPORT_TEXT = {
  get title() { return tr('Health Passport'); }, get bloodGroup() { return tr('Blood group'); }, get allergies() { return tr('Allergies'); },
  get medications() { return tr('Current medications'); }, get conditions() { return tr('Conditions'); }, get contacts() { return tr('Emergency contacts'); },
  get notes() { return tr('Notes'); }, get none() { return tr('None recorded'); },
  get selfReported() { return tr('Self-reported'); }, get documented() { return tr('Supporting document in Vault'); },
  get severity(): Record<Severity, string> { return { mild: tr('Mild'), moderate: tr('Moderate'), severe: tr('Severe'), unknown: tr('Severity not known') }; },
  get disclaimer() { return tr('Entered by the owner. Not verified by MediLoop or a clinician.'); },
};

const PHONE = /^\+?[0-9][0-9 ()-]{5,23}$/;
export function validPhone(value: string) { return PHONE.test(value.trim()); }
function text(value: unknown, max: number, field: string, required = false) {
  const v = typeof value === 'string' ? value.trim() : '';
  if (required && !v) throw new Error(tr('{field} is required.', { field: trValue(field) }));
  if (v.length > max) throw new Error(tr('{field} must be {max} characters or fewer.', { field: trValue(field), max }));
  return v;
}
function list<T>(items: readonly T[], label: string, clean: (item: T) => T): T[] {
  if (items.length > MAX_ENTRIES) throw new Error(tr('Up to {max} entries for {list}.', { max: MAX_ENTRIES, list: trValue(label) }));
  return items.map(clean);
}
const optional = <K extends string>(key: K, value: string) => (value ? { [key]: value } : {}) as Partial<Record<K, string>>;
/** Trim and validate; empty optional fields are omitted (the SQL check rejects unknown keys). */
export function passportFields(input: PassportFields): PassportFields {
  if (input.blood_group !== null && !BLOOD_GROUPS.includes(input.blood_group)) throw new Error(tr('Choose a blood group from the list.'));
  return {
    blood_group: input.blood_group,
    allergies: list(input.allergies, 'allergies', a => {
      if (a.severity && !SEVERITIES.includes(a.severity)) throw new Error(tr('Choose a severity from the list.'));
      return { name: text(a.name, 120, 'Allergy', true), ...optional('reaction', text(a.reaction, 200, 'Reaction')), ...(a.severity ? { severity: a.severity } : {}) };
    }),
    medications: list(input.medications, 'medications', m => ({ name: text(m.name, 120, 'Medication', true), ...optional('dose', text(m.dose, 120, 'Dose')), ...optional('how_often', text(m.how_often, 120, 'How often')) })),
    conditions: list(input.conditions, 'conditions', c => ({ name: text(c.name, 160, 'Condition', true), ...optional('note', text(c.note, 200, 'Note')) })),
    contacts: list(input.contacts, 'contacts', c => {
      const phone = text(c.phone, 40, 'Phone', true);
      if (!validPhone(phone)) throw new Error(tr('Enter a phone number using digits, spaces and an optional +.'));
      return { name: text(c.name, 120, 'Contact name', true), ...optional('relation', text(c.relation, 60, 'Relation')), phone };
    }),
    notes: text(input.notes, 2000, 'Notes'),
  };
}
/** Blood group is "self-reported" unless the owner linked a Vault document as supporting it. */
export function bloodGroupSource(documents: readonly Pick<PassportDocument, 'supports'>[]) {
  return documents.some(d => d.supports === 'blood_group') ? PASSPORT_TEXT.documented : PASSPORT_TEXT.selfReported;
}
export function telUrl(phone: string) { return 'tel:' + phone.replace(/[^0-9+]/g, ''); }
export function isEmpty(p: PassportFields) {
  return !p.blood_group && !p.allergies.length && !p.medications.length && !p.conditions.length && !p.contacts.length && !p.notes.trim();
}
