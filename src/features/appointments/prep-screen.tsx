// Smart Appointment Preparation for one appointment. Everything here is written or ticked by the
// user; MediLoop never suggests, ranks or interprets. Vault documents are linked by id only and
// their titles are shown only while the user has unlocked the Vault with their PIN in this screen.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { router, useFocusEffect } from 'expo-router';
import { Text, TextInput, View } from 'react-native';
import { Button, Card, Chip, Icon, IconButton, useUI } from '@/design/primitives';
import { MotionPressable } from '@/design/motion';
import { makeStyles, useTheme } from '@/design/theme';
import { FEATURE_ICONS } from '@/design/ux-model';
import { LoopLoader } from '@/design/loop';
import { FormField } from '@/components/auth/auth-ui';
import { FeaturePage } from '@/features/community/feature-page';
import { handOffDraft } from '@/features/medi-ai/draft-handoff';
import { vaultService } from '@/features/vault/vault-service';
import type { MedicalDocument } from '@/features/vault/vault-model';
import { formatDate, formatDateTime } from '@/lib/format-date';
import { appointmentService } from './appointment-service';
import type { Appointment } from './appointment-model';
import { draftQuestionsText, EMPTY_FIELDS, LIMITS, move, nextPosition, prepProgress, SYMPTOM_OPTIONS, toggleSymptom, type BringItem, type PrepFields, type Question } from './prep-model';
import { PrepUnavailable, prepService } from './prep-service';

const QUICK_ITEMS = ['ID card', 'Insurance card', 'List of current medicines'] as const;
type Phase = 'loading' | 'ready' | 'unavailable' | 'missing' | 'error';

export function PrepNotAvailable() {
  const ui = useUI();
  return <Card style={{ gap: 10 }}>
    <Text style={ui.heading}>Not available yet</Text>
    <Text style={ui.body}>Appointment preparation is coming in MediLoop’s next update. Your appointment itself is saved and unchanged.</Text>
  </Card>;
}

export function AppointmentPrepScreen({ userId, appointmentId }: { userId: string; appointmentId: string }) {
  const ui = useUI(), s = useStyles(), t = useTheme();
  const service = useMemo(() => prepService(userId), [userId]);
  const [phase, setPhase] = useState<Phase>('loading');
  const [appointment, setAppointment] = useState<Appointment | null>(null);
  const [fields, setFields] = useState<PrepFields>(EMPTY_FIELDS);
  const [followUpId, setFollowUpId] = useState<string | null>(null);
  const [questions, setQuestions] = useState<Question[]>([]);
  const [items, setItems] = useState<BringItem[]>([]);
  const [tab, setTab] = useState<'before' | 'after'>('before');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const epoch = useRef(0);

  const load = useCallback(async () => {
    const v = ++epoch.current; setPhase('loading'); setError('');
    try {
      const appt = await appointmentService(userId).get(appointmentId);
      if (v !== epoch.current) return;
      if (!appt) { setPhase('missing'); return; }
      setAppointment(appt);
      const bundle = await service.load(appointmentId);
      if (v !== epoch.current) return;
      const p = bundle.prep;
      setFields(p ? { symptoms: p.symptoms, symptom_onset: p.symptom_onset, symptom_notes: p.symptom_notes, visit_summary: p.visit_summary,
        recommendations: p.recommendations, medications_noted: p.medications_noted, follow_up_on: p.follow_up_on } : EMPTY_FIELDS);
      setFollowUpId(p?.follow_up_appointment_id ?? null);
      setQuestions(bundle.questions); setItems(bundle.items); setPhase('ready');
    } catch (e) {
      if (v !== epoch.current) return;
      if (e instanceof PrepUnavailable) setPhase('unavailable'); else { setError(e instanceof Error ? e.message : 'Preparation could not load.'); setPhase('error'); }
    }
  }, [appointmentId, service, userId]);
  useFocusEffect(useCallback(() => { void load(); return () => { epoch.current++; }; }, [load]));

  async function run(action: () => Promise<void>, done?: string) {
    if (busy) return;
    setBusy(true); setError(''); setNotice('');
    try { await action(); if (done) setNotice(done); }
    catch (e) { if (e instanceof PrepUnavailable) setPhase('unavailable'); else setError(e instanceof Error ? e.message : 'That did not save. Try again.'); }
    finally { setBusy(false); }
  }
  const saveFields = (next = fields, done = 'Saved.') => run(async () => { await service.savePrep(appointmentId, next); }, done);

  const counts = { questions: questions.length, documents: items.length, packed: items.filter(i => i.packed).length, symptoms: fields.symptoms.length };
  const progress = prepProgress(counts);

  return <FeaturePage title="Prepare" subtitle="Your notes for this appointment" icon={FEATURE_ICONS.appointments}>
    {phase === 'loading' && <LoopLoader size={44} label="Loading your preparation" />}
    {phase === 'missing' && <Card><Text style={ui.body}>This appointment could not be found. It may have been deleted.</Text></Card>}
    {phase === 'error' && <Card style={{ gap: 12 }}><Text accessibilityRole="alert" style={ui.body}>{error}</Text><Button title="Try again" secondary onPress={() => void load()} /></Card>}
    {!!appointment && phase !== 'missing' && <Card style={{ gap: 6 }}>
      <Text style={ui.eyebrow}>YOUR APPOINTMENT</Text>
      <Text style={ui.heading}>{appointment.provider}</Text>
      <Text style={ui.body}>{formatDateTime(appointment.starts_at)}{appointment.facility ? ' · ' + appointment.facility : ''}</Text>
      {phase === 'ready' && <Text style={s.progress}>{progress ?? 'Nothing prepared yet'}</Text>}
    </Card>}
    {phase === 'unavailable' && <PrepNotAvailable />}
    {phase === 'ready' && <>
      <View accessibilityRole="tablist" style={s.tabs}>
        {(['before', 'after'] as const).map(key => <MotionPressable key={key} accessibilityRole="tab" accessibilityState={{ selected: tab === key }}
          onPress={() => setTab(key)} style={[s.tab, tab === key && s.tabOn]}>
          <Text style={[s.tabText, tab === key && s.tabTextOn]}>{key === 'before' ? 'Before the visit' : 'After the visit'}</Text>
        </MotionPressable>)}
      </View>
      {!!error && <Text accessibilityRole="alert" style={s.error}>{error}</Text>}
      {!!notice && <Text accessibilityLiveRegion="polite" style={s.notice}>{notice}</Text>}
      {tab === 'before' ? <>
        <SymptomsCard fields={fields} setFields={setFields} busy={busy} onSave={() => void saveFields()} />
        <QuestionsCard questions={questions} busy={busy} run={run} appointmentId={appointmentId} setQuestions={setQuestions} service={service} />
        <BringCard userId={userId} items={items} busy={busy} run={run} appointmentId={appointmentId} setItems={setItems} service={service} />
      </> : <AfterCard appointment={appointment!} fields={fields} setFields={setFields} busy={busy} followUpId={followUpId}
        onSave={() => void saveFields()} onFollowUp={time => run(async () => {
          const [h, m] = time.split(':');
          if (!/^\d{2}$/.test(h ?? '') || !/^\d{2}$/.test(m ?? '')) throw new Error('Enter the time as HH:MM (24-hour).');
          const created = await appointmentService(userId).save({ provider: appointment!.provider, specialty: appointment!.specialty, facility: appointment!.facility,
            date: fields.follow_up_on ?? '', time, address: appointment!.address, phone: appointment!.phone, notes: 'Follow-up', status: 'upcoming' });
          await service.savePrep(appointmentId, fields, created.id); setFollowUpId(created.id);
        }, 'Follow-up appointment added to Appointments.')} />}
      <Text style={[ui.caption, { color: t.color.muted }]}>Stored privately in your account. MediLoop does not interpret anything you write here.</Text>
    </>}
  </FeaturePage>;
}

type Run = (action: () => Promise<void>, done?: string) => Promise<void>;
type Service = ReturnType<typeof prepService>;

function SymptomsCard({ fields, setFields, busy, onSave }: { fields: PrepFields; setFields: (f: PrepFields) => void; busy: boolean; onSave: () => void }) {
  const ui = useUI(), s = useStyles();
  return <Card style={s.card}>
    <Text accessibilityRole="header" style={ui.heading}>Symptoms</Text>
    <Text style={ui.caption}>Tick anything you want to mention to your doctor. This is your own list; MediLoop doesn’t suggest or interpret symptoms.</Text>
    <View accessibilityLabel="Symptoms to mention" style={s.chips}>
      {SYMPTOM_OPTIONS.map(name => { const on = fields.symptoms.includes(name);
        return <MotionPressable key={name} accessibilityRole="checkbox" accessibilityState={{ checked: on, disabled: busy }} accessibilityLabel={name}
          disabled={busy} onPress={() => setFields({ ...fields, symptoms: toggleSymptom(fields.symptoms, name) })} style={[s.chip, on && s.chipOn]}>
          {!!on && <Icon name="check" size={13} />}<Text style={[s.chipText, on && s.chipTextOn]}>{name}</Text>
        </MotionPressable>; })}
    </View>
    <FormField label="When did it start? (optional)" value={fields.symptom_onset} maxLength={LIMITS.onset} editable={!busy}
      onChangeText={v => setFields({ ...fields, symptom_onset: v })} placeholder="e.g. Since last week" />
    <FormField label="Anything else, in your own words (optional)" value={fields.symptom_notes} maxLength={LIMITS.notes} editable={!busy} multiline
      onChangeText={v => setFields({ ...fields, symptom_notes: v })} style={{ minHeight: 90 }} />
    <Button title="Save symptoms" icon="check" loading={busy} onPress={onSave} />
  </Card>;
}

function QuestionsCard({ questions, busy, run, appointmentId, setQuestions, service }: {
  questions: Question[]; busy: boolean; run: Run; appointmentId: string; setQuestions: (q: Question[]) => void; service: Service;
}) {
  const ui = useUI(), s = useStyles();
  const [text, setText] = useState(''), [editing, setEditing] = useState<{ id: string; text: string } | null>(null);
  const [preview, setPreview] = useState<{ include: boolean; text: string } | null>(null);
  const sorted = [...questions].sort((a, b) => a.position - b.position);
  return <Card style={s.card}>
    <Text accessibilityRole="header" style={ui.heading}>Questions for the doctor</Text>
    <Text style={ui.caption}>Write them down while they’re fresh. You can reorder them by priority.</Text>
    {!sorted.length && <Text style={ui.body}>No questions yet.</Text>}
    {sorted.map((q, index) => editing?.id === q.id ? <View key={q.id} style={s.editRow}>
      <FormField label={`Question ${index + 1}`} value={editing.text} onChangeText={v => setEditing({ id: q.id, text: v })} maxLength={LIMITS.question} multiline editable={!busy} />
      <View style={s.row}><Button title="Save" icon="check" loading={busy} onPress={() => void run(async () => {
        await service.editQuestion(q.id, editing.text); setQuestions(questions.map(x => x.id === q.id ? { ...x, body: editing.text.trim() } : x)); setEditing(null); })} />
        <Button title="Cancel" secondary disabled={busy} onPress={() => setEditing(null)} /></View>
    </View> : <View key={q.id} style={s.listRow}>
      <Text style={s.index}>{index + 1}.</Text>
      <Text style={[ui.body, s.flex, s.strong]}>{q.body}</Text>
      <View style={s.tools}>
        <IconButton label={`Move question ${index + 1} up`} icon="chevron-up" disabled={busy || index === 0} onPress={() => void run(async () => {
          const next = move(questions, q.id, -1); setQuestions(next); await service.reorder('appointment_questions', next); })} />
        <IconButton label={`Move question ${index + 1} down`} icon="chevron-down" disabled={busy || index === sorted.length - 1} onPress={() => void run(async () => {
          const next = move(questions, q.id, 1); setQuestions(next); await service.reorder('appointment_questions', next); })} />
        <IconButton label={`Edit question ${index + 1}`} icon="edit-3" disabled={busy} onPress={() => setEditing({ id: q.id, text: q.body })} />
        <IconButton label={`Delete question ${index + 1}`} icon="trash-2" disabled={busy} onPress={() => void run(async () => {
          await service.remove('appointment_questions', q.id); setQuestions(questions.filter(x => x.id !== q.id)); })} />
      </View>
    </View>)}
    {sorted.length < LIMITS.list && <View style={s.addRow}>
      <View style={s.flex}><FormField label="Add a question" value={text} onChangeText={setText} maxLength={LIMITS.question} editable={!busy} placeholder="e.g. How long until I feel better?" /></View>
      <Button title="Add" icon="plus" disabled={busy || !text.trim()} onPress={() => void run(async () => {
        const saved = await service.addQuestion(appointmentId, text, nextPosition(questions)); setQuestions([...questions, saved]); setText(''); })} />
    </View>}
    {!preview ? <Button title="Help me draft questions" icon={FEATURE_ICONS.mediAI} secondary disabled={busy}
      onPress={() => setPreview({ include: false, text: draftQuestionsText(sorted, false) })} />
      : <View style={s.preview}>
        <Text style={ui.heading}>Check before opening Medi AI</Text>
        <Text style={ui.caption}>Only the text below goes into a new Medi AI chat, as a draft. Nothing is sent until you tap Send there. Your symptoms, notes, documents and appointment details are not included.</Text>
        {!!sorted.length && <MotionPressable accessibilityRole="checkbox" accessibilityState={{ checked: preview.include }}
          onPress={() => setPreview({ include: !preview.include, text: draftQuestionsText(sorted, !preview.include) })} style={s.checkRow}>
          <Icon name={preview.include ? 'check-square' : 'square'} size={18} /><Text style={[ui.body, s.flex]}>Include my questions above</Text>
        </MotionPressable>}
        <PreviewInput value={preview.text} onChange={v => setPreview({ ...preview, text: v })} />
        <View style={s.row}>
          <Button title="Open in Medi AI" icon="arrow-right" disabled={!preview.text.trim()} onPress={() => { handOffDraft(preview.text); setPreview(null); router.push('/ai-chat'); }} />
          <Button title="Cancel" secondary onPress={() => setPreview(null)} />
        </View>
      </View>}
  </Card>;
}
function PreviewInput({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const s = useStyles(), t = useTheme();
  return <TextInput accessibilityLabel="Text to open in Medi AI" multiline value={value} onChangeText={onChange} maxLength={4000}
    placeholderTextColor={t.color.muted} style={s.previewInput} textAlignVertical="top" />;
}

function BringCard({ userId, items, busy, run, appointmentId, setItems, service }: {
  userId: string; items: BringItem[]; busy: boolean; run: Run; appointmentId: string; setItems: (i: BringItem[]) => void; service: Service;
}) {
  const ui = useUI(), s = useStyles();
  const [text, setText] = useState('');
  const [titles, setTitles] = useState<Record<string, string>>({});
  const [picker, setPicker] = useState<{ pin: string; docs: MedicalDocument[] | null } | null>(null);
  const vault = useMemo(() => vaultService(userId), [userId]);
  const unlocked = useRef(false);
  // Never leave the Vault unlocked behind this screen.
  useEffect(() => () => { if (unlocked.current) void vault.pin('lock').catch(() => {}); }, [vault]);
  const sorted = [...items].sort((a, b) => a.position - b.position);
  const add = (item: { label: string } | { documentId: string }) => run(async () => {
    const saved = await service.addItem(appointmentId, item, nextPosition(items)); setItems([...items, saved]); });
  async function openVault() {
    await run(async () => {
      const result = await vault.pin('unlock', picker?.pin ?? '');
      if (result !== 'unlocked') throw new Error(result === 'incorrect' ? 'That PIN is not correct.' : result === 'setup' ? 'Set up your Medical Vault first.' : 'The Vault could not be unlocked. Try again.');
      unlocked.current = true;
      const docs = await vault.list();
      setTitles(Object.fromEntries(docs.map(d => [d.id, d.title])));
      setPicker({ pin: '', docs: docs.filter(d => d.upload_status === 'ready') });
    });
  }
  async function closeVault() {
    setPicker(null);
    if (unlocked.current) { unlocked.current = false; await vault.pin('lock').catch(() => {}); }
  }
  return <Card style={s.card}>
    <Text accessibilityRole="header" style={ui.heading}>Documents to bring</Text>
    <Text style={ui.caption}>Tick each one when it’s packed.</Text>
    {!sorted.length && <Text style={ui.body}>Nothing on the list yet.</Text>}
    {sorted.map(item => { const name = item.label ?? (item.document_id && titles[item.document_id]) ?? 'Medical Vault document';
      return <View key={item.id} style={s.listRow}>
        <MotionPressable accessibilityRole="checkbox" accessibilityLabel={name} accessibilityState={{ checked: item.packed, disabled: busy }} disabled={busy}
          onPress={() => void run(async () => { await service.setPacked(item.id, !item.packed); setItems(items.map(x => x.id === item.id ? { ...x, packed: !x.packed } : x)); })}
          style={[s.checkRow, s.flex]}>
          <Icon name={item.packed ? 'check-square' : 'square'} size={20} />
          <View style={s.flex}><Text style={[ui.body, s.strong, item.packed && s.done]}>{name}</Text>
            {!!item.document_id && <Text style={ui.caption}>{titles[item.document_id] ? 'From your Medical Vault' : 'From your Medical Vault · unlock to see the title'}</Text>}</View>
        </MotionPressable>
        <IconButton label={`Remove ${name}`} icon="trash-2" disabled={busy} onPress={() => void run(async () => {
          await service.remove('appointment_bring_items', item.id); setItems(items.filter(x => x.id !== item.id)); })} />
      </View>; })}
    <View style={s.chips}>{QUICK_ITEMS.filter(q => !items.some(i => i.label === q)).map(q =>
      <MotionPressable key={q} accessibilityRole="button" accessibilityLabel={'Add ' + q} disabled={busy} onPress={() => void add({ label: q })} style={s.chip}>
        <Icon name="plus" size={13} /><Text style={s.chipText}>{q}</Text></MotionPressable>)}</View>
    <View style={s.addRow}>
      <View style={s.flex}><FormField label="Add something else" value={text} onChangeText={setText} maxLength={LIMITS.item} editable={!busy} /></View>
      <Button title="Add" icon="plus" disabled={busy || !text.trim()} onPress={() => void add({ label: text }).then(() => setText(''))} />
    </View>
    {!picker ? <Button title="Add from Medical Vault" icon={FEATURE_ICONS.vault} secondary disabled={busy} onPress={() => setPicker({ pin: '', docs: null })} />
      : <View style={s.preview}>
        {picker.docs === null ? <>
          <Text style={ui.heading}>Unlock your Medical Vault</Text>
          <Text style={ui.caption}>Only a link is saved here. The document stays in your Vault and is never sent to Medi AI.</Text>
          <FormField label="Vault PIN" value={picker.pin} onChangeText={v => setPicker({ ...picker, pin: v })} secureTextEntry keyboardType="number-pad" maxLength={12} autoComplete="off" editable={!busy} />
          <View style={s.row}><Button title="Unlock" icon={FEATURE_ICONS.vault} loading={busy} disabled={!/^\d{6,12}$/.test(picker.pin)} onPress={() => void openVault()} />
            <Button title="Cancel" secondary disabled={busy} onPress={() => void closeVault()} /></View>
        </> : <>
          <Text style={ui.heading}>Choose documents</Text>
          {!picker.docs.length && <Text style={ui.body}>Your Vault has no documents yet.</Text>}
          {picker.docs.map(d => { const linked = items.some(i => i.document_id === d.id);
            return <MotionPressable key={d.id} accessibilityRole="button" accessibilityState={{ disabled: linked || busy }} disabled={linked || busy}
              onPress={() => void add({ documentId: d.id })} style={[s.checkRow, linked && s.done]}>
              <Icon name={linked ? 'check' : 'file-text'} size={18} />
              <View style={s.flex}><Text style={[ui.body, s.strong]}>{d.title}</Text><Text style={ui.caption}>{d.category}{d.document_date ? ' · ' + formatDate(d.document_date) : ''}</Text></View>
              {!linked && <Chip label="ADD" accent />}
            </MotionPressable>; })}
          <Button title="Done and lock Vault" icon="check" secondary disabled={busy} onPress={() => void closeVault()} />
        </>}
      </View>}
  </Card>;
}

function AfterCard({ appointment, fields, setFields, busy, followUpId, onSave, onFollowUp }: {
  appointment: Appointment; fields: PrepFields; setFields: (f: PrepFields) => void; busy: boolean; followUpId: string | null;
  onSave: () => void; onFollowUp: (time: string) => Promise<void>;
}) {
  const ui = useUI(), s = useStyles();
  const original = new Date(appointment.starts_at);
  const [time, setTime] = useState(`${String(original.getHours()).padStart(2, '0')}:${String(original.getMinutes()).padStart(2, '0')}`);
  const [confirm, setConfirm] = useState(false);
  return <Card style={s.card}>
    <Text accessibilityRole="header" style={ui.heading}>Visit conclusion</Text>
    <Text style={ui.caption}>Write down what you were told, in your own words, so you don’t forget it.</Text>
    <FormField label="What the doctor said" value={fields.visit_summary} maxLength={LIMITS.summary} multiline editable={!busy}
      onChangeText={v => setFields({ ...fields, visit_summary: v })} style={{ minHeight: 90 }} />
    <FormField label="Recommendations" value={fields.recommendations} maxLength={LIMITS.recommendations} multiline editable={!busy}
      onChangeText={v => setFields({ ...fields, recommendations: v })} style={{ minHeight: 70 }} />
    <FormField label="Medications mentioned" value={fields.medications_noted} maxLength={LIMITS.medications} multiline editable={!busy}
      onChangeText={v => setFields({ ...fields, medications_noted: v })} placeholder="As written on your prescription" style={{ minHeight: 70 }} />
    <FormField label="Follow-up date (YYYY-MM-DD, optional)" value={fields.follow_up_on ?? ''} maxLength={10} editable={!busy} autoCapitalize="none"
      onChangeText={v => setFields({ ...fields, follow_up_on: v.trim() ? v.trim() : null })} />
    <Button title="Save conclusion" icon="check" loading={busy} onPress={onSave} />
    {!!fields.follow_up_on && !followUpId && (!confirm
      ? <Button title="Create a follow-up appointment" icon={FEATURE_ICONS.appointments} secondary disabled={busy} onPress={() => setConfirm(true)} />
      : <View style={s.preview}>
        <Text style={ui.body}>Add an appointment with {appointment.provider} on {formatDate(fields.follow_up_on)}? This only adds it to your own list; it does not book anything.</Text>
        <FormField label="Time (HH:MM, 24-hour)" value={time} onChangeText={setTime} maxLength={5} editable={!busy} autoCapitalize="none" />
        <View style={s.row}><Button title="Add follow-up" icon="plus" loading={busy} onPress={() => void onFollowUp(time).then(() => setConfirm(false))} />
          <Button title="Cancel" secondary disabled={busy} onPress={() => setConfirm(false)} /></View>
      </View>)}
    {!!followUpId && <View style={s.checkRow}><Icon name="check" size={16} /><Text style={[ui.body, s.flex]}>Follow-up appointment saved in Appointments.</Text></View>}
  </Card>;
}

const useStyles = makeStyles(t => ({
  card: { gap: 14 },
  progress: { color: t.color.mintInk, fontSize: 14, fontWeight: '600', paddingTop: 4 },
  tabs: { flexDirection: 'row', gap: 6, padding: 4, borderRadius: t.radius.pill, backgroundColor: t.color.elevated },
  tab: { flex: 1, minHeight: 44, borderRadius: t.radius.pill, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 10 },
  tabOn: { backgroundColor: t.color.surface, borderWidth: 1, borderColor: t.color.border },
  tabText: { color: t.color.muted, fontSize: 14, fontWeight: '600' },
  tabTextOn: { color: t.color.text },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { minHeight: 40, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, borderRadius: t.radius.pill, borderWidth: 1, borderColor: t.color.border, backgroundColor: t.color.surface },
  chipOn: { borderColor: t.color.accent, backgroundColor: t.color.accentSurface },
  chipText: { color: t.color.text, fontSize: 14 },
  chipTextOn: { color: t.color.accent, fontWeight: '600' },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  addRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 8 },
  listRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 4, borderBottomWidth: 1, borderColor: t.color.border },
  editRow: { gap: 8 },
  index: { color: t.color.accent, fontSize: 15, fontWeight: '700', minWidth: 22 },
  tools: { flexDirection: 'row', gap: 4 },
  flex: { flex: 1, minWidth: 0 },
  strong: { color: t.color.text },
  done: { opacity: 0.6 },
  checkRow: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44 },
  preview: { gap: 12, padding: 14, borderRadius: t.radius.sm, borderWidth: 1, borderColor: t.color.accentBorder, backgroundColor: t.color.accentSurface },
  previewInput: { minHeight: 110, color: t.color.text, backgroundColor: t.color.surface, borderWidth: 1, borderColor: t.color.border, borderRadius: t.radius.sm, padding: 12, fontSize: 15, lineHeight: 21 },
  error: { color: t.color.error, fontSize: 14, lineHeight: 20 },
  notice: { color: t.color.mintInk, fontSize: 14, fontWeight: '600' },
}));
