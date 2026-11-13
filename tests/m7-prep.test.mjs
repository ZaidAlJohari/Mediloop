import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadTypeScript } from './load-typescript.mjs';
const read = p => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const model = await loadTypeScript(new URL('../src/features/appointments/prep-model.ts', import.meta.url));
const api = await loadTypeScript(new URL('../src/features/appointments/prep-api.ts', import.meta.url));
const handoff = await loadTypeScript(new URL('../src/features/medi-ai/draft-handoff.ts', import.meta.url));

// Minimal chainable stand-in for the Supabase query builder: every call is recorded and the
// awaited result comes from `respond(table, calls)`.
function fakeDb(respond) {
  const log = [];
  return { log, from(table) {
    const calls = [];
    const builder = new Proxy({}, { get(_, name) {
      if (name === 'then') return (ok, fail) => Promise.resolve(respond(table, calls)).then(ok, fail);
      return (...args) => { calls.push([name, ...args]); log.push([table, name, ...args]); return builder; };
    } });
    return builder;
  } };
}
const MISSING = { data: null, error: { code: 'PGRST205', message: "Could not find the table 'public.appointment_prep' in the schema cache" } };

test('Symptom list is neutral: alphabetical everyday words, no severity, conditions or advice', () => {
  const list = [...model.SYMPTOM_OPTIONS];
  assert.deepEqual(list, [...list].sort((a, b) => a.localeCompare(b)), 'alphabetical, so nothing is ranked');
  for (const s of list) assert.doesNotMatch(s, /severe|serious|urgent|possible|risk|sign of|diagnos|disease|infection|covid|cancer|heart attack|stroke|see a doctor/i, s);
  const screen = read('src/features/appointments/prep-screen.tsx');
  assert.match(screen, /MediLoop doesn’t suggest or interpret symptoms/);
  assert.doesNotMatch(screen, /you may have|could be a sign|likely|we recommend|diagnos(?!is\b)/i);
});
test('Preparation fields are trimmed, bounded and validated without changing what the user wrote', () => {
  const f = model.prepFields({ ...model.EMPTY_FIELDS, symptoms: ['Cough', ' Cough ', 'Fever'], symptom_notes: '  worse at night  ', follow_up_on: '2026-12-01' });
  assert.deepEqual(f.symptoms, ['Cough', 'Fever']); assert.equal(f.symptom_notes, 'worse at night'); assert.equal(f.follow_up_on, '2026-12-01');
  assert.throws(() => model.prepFields({ ...model.EMPTY_FIELDS, follow_up_on: '2026-02-30' }));
  assert.throws(() => model.prepFields({ ...model.EMPTY_FIELDS, follow_up_on: '1/12/2026' }));
  assert.throws(() => model.prepFields({ ...model.EMPTY_FIELDS, visit_summary: 'x'.repeat(4001) }));
  assert.throws(() => model.cleanText('   ', 500, true));
  assert.deepEqual(model.toggleSymptom(['Cough'], 'Cough'), []); assert.deepEqual(model.toggleSymptom([], 'Cough'), ['Cough']);
});
test('Questions reorder by moving one step and renumbering; edges are no-ops', () => {
  const qs = [{ id: 'a', position: 0 }, { id: 'b', position: 1 }, { id: 'c', position: 2 }];
  assert.deepEqual(model.move(qs, 'c', -1).map(q => [q.id, q.position]), [['a', 0], ['c', 1], ['b', 2]]);
  assert.deepEqual(model.move(qs, 'a', -1).map(q => q.id), ['a', 'b', 'c']);
  assert.equal(model.nextPosition(qs), 3); assert.equal(model.nextPosition([]), 0);
});
test('Progress reads "3 questions · 2 documents" from saved records only', () => {
  assert.equal(model.prepProgress({ questions: 3, documents: 2, packed: 0, symptoms: 0 }), '3 questions · 2 documents');
  assert.equal(model.prepProgress({ questions: 1, documents: 1, packed: 1, symptoms: 2 }), '1 question · 1 document · 2 symptoms noted');
  assert.equal(model.prepProgress({ questions: 0, documents: 0, packed: 0, symptoms: 0 }), null);
  assert.equal(model.prepProgress(undefined), null);
});
test('"Help me draft questions" builds only generic text plus the user\'s own questions, if they choose', () => {
  const qs = [{ body: 'Second?', position: 1 }, { body: 'First?', position: 0 }];
  assert.equal(model.draftQuestionsText(qs, false), model.DRAFT_INTRO);
  assert.equal(model.draftQuestionsText(qs, true), model.DRAFT_INTRO + '\n\nQuestions I have so far:\n- First?\n- Second?');
  const screen = read('src/features/appointments/prep-screen.tsx');
  assert.match(screen, /Only the text below goes into a new Medi AI chat, as a draft\. Nothing is sent until you tap Send there\./);
  assert.match(screen, /onPress=\{\(\) => \{ handOffDraft\(preview\.text\); setPreview\(null\); router\.push\('\/ai-chat'\); \}\}/, 'only the previewed text, no URL params');
  assert.doesNotMatch(screen, /handOffDraft\([^)]*(symptom|fields|items|appointment|titles)/);
});
test('Draft hand-off is one-shot, expires, trimmed, bounded and only fills a new conversation\'s draft', () => {
  handoff.handOffDraft('  Hello  ', 1000);
  assert.equal(handoff.takeHandedOffDraft(1000 + 5000), 'Hello'); assert.equal(handoff.takeHandedOffDraft(1000 + 5000), null);
  handoff.handOffDraft('Late', 0); assert.equal(handoff.takeHandedOffDraft(handoff.HANDOFF_TTL_MS + 1), null);
  handoff.handOffDraft('x'.repeat(9000), 0); assert.equal(handoff.takeHandedOffDraft(1).length, handoff.HANDOFF_MAX);
  const chat = read('src/features/medi-ai/chat-screen.tsx');
  assert.match(chat, /if \(starterUsed\.current \|\| conversationId\) return;\s*const text = takeHandedOffDraft\(\) \?\? starterText\(starter\);\s*if \(text\) \{ starterUsed\.current = true; chat\.draft\(text\); \}/);
  assert.doesNotMatch(read('src/features/medi-ai/draft-handoff.ts'), /AsyncStorage|localStorage|fetch|router/);
});
test('Missing tables on the current hosted database are detected as "not available yet"', () => {
  assert.equal(model.isMissingFeature({ code: 'PGRST205' }), true); assert.equal(model.isMissingFeature({ code: '42P01' }), true);
  assert.equal(model.isMissingFeature({ message: 'relation "public.appointment_prep" does not exist' }), true);
  assert.equal(model.isMissingFeature({ code: '42501', message: 'permission denied' }), false); assert.equal(model.isMissingFeature(null), false);
});
test('Service: with the M7 tables missing, load and saves report PrepUnavailable and counts return null', async () => {
  const svc = api.createPrepService('user-1', fakeDb(() => MISSING));
  await assert.rejects(svc.load('appt-1'), e => e instanceof api.PrepUnavailable);
  await assert.rejects(svc.addQuestion('appt-1', 'Q?', 0), e => e instanceof api.PrepUnavailable);
  assert.equal(await svc.counts(['appt-1']), null);
  const other = api.createPrepService('user-1', fakeDb(() => ({ data: null, error: { code: '08006', message: 'network' } })));
  await assert.rejects(other.load('appt-1'), e => !(e instanceof api.PrepUnavailable) && /could not load/.test(e.message));
});
test('Service: every query is scoped to the signed-in user; counts aggregate per appointment', async () => {
  const db = fakeDb((table) => ({ error: null, data: table === 'appointment_questions' ? [{ appointment_id: 'a' }, { appointment_id: 'a' }]
    : table === 'appointment_bring_items' ? [{ appointment_id: 'a', packed: true }, { appointment_id: 'b', packed: false }] : [{ appointment_id: 'b', symptoms: ['Cough'] }] }));
  const counts = await api.createPrepService('user-1', db).counts(['a', 'b']);
  assert.deepEqual(counts, { a: { questions: 2, documents: 1, packed: 1, symptoms: 0 }, b: { questions: 0, documents: 1, packed: 0, symptoms: 1 } });
  for (const table of ['appointment_questions', 'appointment_bring_items', 'appointment_prep'])
    assert.ok(db.log.some(([t, name, col, value]) => t === table && name === 'eq' && col === 'user_id' && value === 'user-1'), table);
});
test('Service: first save creates the record, later saves update it (no upsert over ownership columns)', async () => {
  let updates = 0, inserts = 0;
  const db = fakeDb((table, calls) => {
    if (calls.some(c => c[0] === 'update')) { updates++; return { data: [], error: null }; }
    if (calls.some(c => c[0] === 'insert')) { inserts++; return { data: { appointment_id: 'a' }, error: null }; }
    return { data: null, error: null };
  });
  await api.createPrepService('user-1', db).savePrep('a', { ...model.EMPTY_FIELDS, symptoms: ['Cough'] });
  assert.equal(updates, 1); assert.equal(inserts, 1);
  assert.ok(!db.log.some(([, name]) => name === 'upsert'));
});
test('UI: the app keeps working before the migration (calm "Not available yet", no progress noise)', () => {
  const screen = read('src/features/appointments/prep-screen.tsx');
  assert.match(screen, /if \(e instanceof PrepUnavailable\) setPhase\('unavailable'\)/); assert.match(screen, /\{phase === 'unavailable' && <PrepNotAvailable \/>\}/);
  assert.match(screen, /<Text style=\{ui\.heading\}>\{tr\('Not available yet'\)\}<\/Text>/);
  assert.match(read('src/features/appointments/upcoming-appointments.tsx'), /\{counts!==null&&<Text style=\{s\.progress\}>/);
  assert.match(read('src/features/appointments/appointments-screen.tsx'), /\{counts!==null&&<Text/);
  assert.match(read('src/features/appointments/use-prep-counts.ts'), /\.catch\(\(\) => \{\}\)/);
});
test('Vault links: only ids are saved, titles appear only after a PIN unlock here, and the Vault is locked again', () => {
  const screen = read('src/features/appointments/prep-screen.tsx'), picker = read('src/features/vault/vault-picker.tsx');
  assert.match(screen, /service\.addItem\(appointmentId, item, nextPosition\(items\)\)/); assert.match(screen, /onPick=\{doc => add\(\{ documentId: doc\.id \}\)\}/);
  assert.match(picker, /vault\.pin\('unlock', pin\)/); assert.match(picker, /useEffect\(\(\) => \(\) => \{ if \(unlocked\.current\) void vault\.pin\('lock'\)/);
  assert.match(picker, /Done and lock Vault/); assert.match(screen, /unlock to see the title/);
  assert.doesNotMatch(read('src/features/appointments/prep-api.ts'), /title/);
  assert.doesNotMatch(picker, /AsyncStorage|localStorage|medi-ai|functions\.invoke/);
});

test('QA: Prep only clears typed text / closes the follow-up form when the save succeeded; "Saved." is translated', () => {
  const screen = read('src/features/appointments/prep-screen.tsx');
  assert.match(screen, /async function run\(action: \(\) => Promise<void>, done\?: string\): Promise<boolean> \{/);
  assert.match(screen, /try \{ await action\(\); if \(done\) setNotice\(done\); return true; \}/);
  assert.match(screen, /return false; \}\s*finally \{ setBusy\(false\); \}/, 'a failed save resolves false');
  assert.match(screen, /void add\(\{ label: text \}\)\.then\(ok => \{ if \(ok\) setText\(''\); \}\)/, 'the typed item survives a failed save');
  assert.match(screen, /void onFollowUp\(time\)\.then\(ok => \{ if \(ok\) setConfirm\(false\); \}\)/, 'the follow-up form stays open after a failure');
  assert.doesNotMatch(screen, /\.then\(\(\) => set(Text|Confirm)/);
  assert.match(screen, /done = tr\('Saved\.'\)/); assert.doesNotMatch(screen, /done = 'Saved\.'/);
});
