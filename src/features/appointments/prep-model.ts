// Smart Appointment Preparation: pure model (unit-tested). Everything is entered by the user.
// MediLoop never suggests, ranks or interprets symptoms: the list below is a neutral, alphabetical
// set of everyday words the user may tick, with no severity, no grouping and no conditions.
export const SYMPTOM_OPTIONS = [
  'Appetite changes', 'Cough', 'Dizziness', 'Fever', 'Headache', 'Mood changes', 'Nausea', 'Pain',
  'Rash or skin changes', 'Shortness of breath', 'Sleep changes', 'Sore throat', 'Stomach upset', 'Tiredness',
] as const;
export const LIMITS = { question: 500, item: 120, onset: 120, notes: 2000, summary: 4000, recommendations: 4000, medications: 2000, symptoms: 40, list: 50 } as const;

export type Prep = {
  appointment_id: string; user_id: string; symptoms: string[]; symptom_onset: string; symptom_notes: string;
  visit_summary: string; recommendations: string; medications_noted: string;
  follow_up_on: string | null; follow_up_appointment_id: string | null; created_at: string; updated_at: string;
};
export type PrepFields = Pick<Prep, 'symptoms' | 'symptom_onset' | 'symptom_notes' | 'visit_summary' | 'recommendations' | 'medications_noted' | 'follow_up_on'>;
export type Question = { id: string; appointment_id: string; user_id: string; position: number; body: string; created_at: string; updated_at: string };
export type BringItem = { id: string; appointment_id: string; user_id: string; position: number; label: string | null; document_id: string | null; packed: boolean; created_at: string; updated_at: string };
export const EMPTY_FIELDS: PrepFields = { symptoms: [], symptom_onset: '', symptom_notes: '', visit_summary: '', recommendations: '', medications_noted: '', follow_up_on: null };

/** Free text written by the user: trimmed and length-checked, otherwise unchanged. */
export function cleanText(value: string, max: number, required = false) {
  const text = value.trim();
  if (required && !text) throw new Error('Write something first.');
  if (text.length > max) throw new Error(`Keep this under ${max} characters.`);
  return text;
}
export function prepFields(input: PrepFields): PrepFields {
  const symptoms = [...new Set(input.symptoms.map(s => s.trim()).filter(Boolean))];
  if (symptoms.length > LIMITS.symptoms || symptoms.some(s => s.length > 60)) throw new Error('Too many symptom entries.');
  if (input.follow_up_on !== null && !/^\d{4}-\d{2}-\d{2}$/.test(input.follow_up_on)) throw new Error('Enter the follow-up date as YYYY-MM-DD.');
  if (input.follow_up_on) {
    const [y, m, d] = input.follow_up_on.split('-').map(Number), date = new Date(y, m - 1, d);
    if (y < 1900 || y > 2199 || date.getMonth() !== m - 1 || date.getDate() !== d) throw new Error('Enter a real follow-up date.');
  }
  return {
    symptoms,
    symptom_onset: cleanText(input.symptom_onset, LIMITS.onset), symptom_notes: cleanText(input.symptom_notes, LIMITS.notes),
    visit_summary: cleanText(input.visit_summary, LIMITS.summary), recommendations: cleanText(input.recommendations, LIMITS.recommendations),
    medications_noted: cleanText(input.medications_noted, LIMITS.medications), follow_up_on: input.follow_up_on || null,
  };
}
export function toggleSymptom(list: readonly string[], symptom: string) {
  return list.includes(symptom) ? list.filter(s => s !== symptom) : [...list, symptom];
}
/** Move one entry up or down and renumber positions 0..n-1. */
export function move<T extends { id: string; position: number }>(list: readonly T[], id: string, direction: -1 | 1): T[] {
  const sorted = [...list].sort((a, b) => a.position - b.position);
  const from = sorted.findIndex(x => x.id === id), to = from + direction;
  if (from < 0 || to < 0 || to >= sorted.length) return sorted;
  [sorted[from], sorted[to]] = [sorted[to], sorted[from]];
  return sorted.map((x, position) => ({ ...x, position }));
}
export function nextPosition(list: readonly { position: number }[]) {
  return list.reduce((max, x) => Math.max(max, x.position + 1), 0);
}

export type PrepCounts = { questions: number; documents: number; packed: number; symptoms: number };
const plural = (n: number, one: string, many = one + 's') => `${n} ${n === 1 ? one : many}`;
/** "3 questions · 2 documents" from saved records only; null when nothing is prepared yet. */
export function prepProgress(c: PrepCounts | null | undefined): string | null {
  if (!c) return null;
  const parts = [c.questions && plural(c.questions, 'question'), c.documents && plural(c.documents, 'document'), c.symptoms && plural(c.symptoms, 'symptom') + ' noted'].filter(Boolean);
  return parts.length ? parts.join(' · ') : null;
}

// "Help me draft questions": the user sees and edits this exact text on a preview before anything
// is opened in Medi AI. Only the user's own questions are included, and only if they choose to.
// Symptoms, notes, documents and appointment details are never added.
export const DRAFT_INTRO = 'Help me prepare questions for a doctor visit. Ask me what I would like to discuss.';
export function draftQuestionsText(questions: readonly Pick<Question, 'body' | 'position'>[], includeMine: boolean) {
  const mine = [...questions].sort((a, b) => a.position - b.position).map(q => q.body.trim()).filter(Boolean);
  return includeMine && mine.length ? `${DRAFT_INTRO}\n\nQuestions I have so far:\n${mine.map(q => '- ' + q).join('\n')}` : DRAFT_INTRO;
}

/**
 * The hosted database may not have the M7 tables yet (applied in a supervised session).
 * PostgREST reports a missing table as PGRST205 (or 42P01 from Postgres); treat those as
 * "not available yet" rather than an error.
 */
export function isMissingFeature(error: unknown) {
  if (!error || typeof error !== 'object') return false;
  const e = error as { code?: unknown; status?: unknown; message?: unknown };
  return e.code === 'PGRST205' || e.code === '42P01' || e.code === 'PGRST202' || e.status === 404
    || (typeof e.message === 'string' && /schema cache|does not exist/i.test(e.message));
}
