// Health Passport: the owner's own emergency summary, as a card designed to be shown to a
// paramedic or doctor. Nothing is inferred or verified by MediLoop. No QR or public sharing yet.
// Layout uses flex rows, gap and logical alignment only (no left/right), so it mirrors for Arabic.
import { useCallback, useMemo, useRef, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { Linking, StyleSheet, Text, View } from 'react-native';
import { Button, Card, Chip, Icon, IconButton, useUI, type IconName } from '@/design/primitives';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { LoopLoader, useSvgId } from '@/design/loop';
import { MotionPressable } from '@/design/motion';
import { makeStyles, useTheme } from '@/design/theme';
import { FEATURE_ICONS, MEDICATION_ICON } from '@/design/ux-model';
import { FormField } from '@/components/auth/auth-ui';
import { FeaturePage } from '@/features/community/feature-page';
import { fetchProfile } from '@/features/profile/profile-service';
import { VaultPicker } from '@/features/vault/vault-picker';
import { formatDate } from '@/lib/format-date';
import { BLOOD_GROUPS, bloodGroupSource, EMPTY_PASSPORT, isEmpty, MAX_ENTRIES, PASSPORT_TEXT as T, SEVERITIES, SUPPORTS, telUrl,
  type Allergy, type Contact, type PassportDocument, type PassportFields, type Supports } from './passport-model';
import { PassportUnavailable, passportService } from './passport-service';
import type { ShareSection } from './share-model';
import { ShareManager } from './share-manager';
import { tr } from '@/i18n';
import { requireAccount } from '@/lib/guest-mode';

type Phase = 'loading' | 'ready' | 'unavailable' | 'error';
const SUPPORT_LABELS = { blood_group: 'Blood group', allergies: 'Allergies', medications: 'Medications', conditions: 'Conditions', general: 'General' } as const satisfies Record<Supports, string>;

export function PassportScreen({ userId }: { userId: string }) {
  const ui = useUI();
  const service = useMemo(() => passportService(userId), [userId]);
  const [phase, setPhase] = useState<Phase>('loading');
  const [saved, setSaved] = useState<PassportFields>(EMPTY_PASSPORT);
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);
  const [documents, setDocuments] = useState<PassportDocument[]>([]);
  const [owner, setOwner] = useState<{ name: string | null; dob: string | null }>({ name: null, dob: null });
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState('');
  const epoch = useRef(0);
  const load = useCallback(async () => {
    const v = ++epoch.current; setPhase('loading'); setError('');
    try {
      const [{ passport, documents: docs }, profile] = await Promise.all([service.load(), fetchProfile().catch(() => null)]);
      if (v !== epoch.current) return;
      setSaved(passport ? { blood_group: passport.blood_group, allergies: passport.allergies, medications: passport.medications,
        conditions: passport.conditions, contacts: passport.contacts, notes: passport.notes } : EMPTY_PASSPORT);
      setUpdatedAt(passport?.updated_at ?? null); setDocuments(docs);
      setOwner({ name: profile?.full_name ?? null, dob: profile?.date_of_birth ?? null }); setPhase('ready');
    } catch (e) {
      if (v !== epoch.current) return;
      if (e instanceof PassportUnavailable) setPhase('unavailable'); else { setError(e instanceof Error ? e.message : tr('Could not load.')); setPhase('error'); }
    }
  }, [service]);
  useFocusEffect(useCallback(() => { void load(); return () => { epoch.current++; }; }, [load]));

  return <FeaturePage title={T.title} subtitle={tr('Your emergency summary, entered by you')} icon={FEATURE_ICONS.passport}>
    {phase === 'loading' && <LoopLoader size={44} label={tr('Loading your Health Passport')} />}
    {phase === 'error' && <Card style={{ gap: 12 }}><Text accessibilityRole="alert" style={ui.body}>{error}</Text><Button title={tr('Try again')} secondary onPress={() => void load()} /></Card>}
    {phase === 'unavailable' && <PassportNotAvailable />}
    {phase === 'ready' && (editing
      ? <PassportEditor userId={userId} initial={saved} documents={documents} setDocuments={setDocuments} service={service}
        onDone={(next, at) => { if (next) { setSaved(next); setUpdatedAt(at); } setEditing(false); }} onUnavailable={() => setPhase('unavailable')} />
      : <>
        <PassportCard passport={saved} documents={documents} owner={owner} updatedAt={updatedAt} />
        <Button title={isEmpty(saved) ? tr('Fill in your Health Passport') : tr('Edit Health Passport')} icon="edit-3" onPress={() => { if (requireAccount()) setEditing(true); }} />
        {!isEmpty(saved) && <ShareManager userId={userId} />}
      </>)}
  </FeaturePage>;
}

export function PassportNotAvailable() {
  const ui = useUI();
  return <Card style={{ gap: 10 }}>
    <Text style={ui.heading}>{tr('Not available yet')}</Text>
    <Text style={ui.body}>{tr('The Health Passport is coming in MediLoop’s next update. Nothing you’ve saved elsewhere is affected.')}</Text>
  </Card>;
}

/** The card a paramedic or doctor would read. Owner-entered values only, clearly labelled. */
export function PassportCard({ passport, documents, owner, updatedAt, only }: {
  passport: PassportFields; documents: readonly Pick<PassportDocument, 'supports'>[]; owner: { name: string | null; dob: string | null }; updatedAt: string | null;
  /** Shared view: render only these sections (others are left out, never shown as empty). */
  only?: readonly ShareSection[];
}) {
  const show = (k: ShareSection) => !only || only.includes(k);
  const ui = useUI(), s = useStyles(), t = useTheme();
  const [calling, setCalling] = useState<string | null>(null);
  const [callError, setCallError] = useState(false);
  return <View accessibilityLabel={T.title} style={s.card}>
    <View style={s.band}>
      <RibbonBand />
      <View style={s.bandRow}><Icon name={FEATURE_ICONS.passport} size={16} color={t.brand.onBand} /><Text style={s.bandTitle}>{T.title.toUpperCase()}</Text></View>
      {!!owner.name && <Text style={s.name}>{owner.name}</Text>}
      {!!owner.dob && <Text style={s.bandMeta}>{tr('Born {date}', { date: formatDate(owner.dob) })}</Text>}
    </View>
    <View style={s.body}>
      {show('blood_group') && <View style={s.bloodRow}>
        <View style={s.bloodBox}><Text style={s.bloodLabel}>{T.bloodGroup}</Text><Text style={s.blood}>{passport.blood_group ?? '—'}</Text></View>
        {!!passport.blood_group && <Chip label={bloodGroupSource(documents).toUpperCase()} accent={bloodGroupSource(documents) === T.documented} />}
      </View>}
      {show('allergies') && <Section title={T.allergies} icon="alert-triangle">
        {passport.allergies.length ? passport.allergies.map((a, i) => <View key={i} style={s.entry}>
          <View style={s.entryHead}><Text style={s.entryName}>{a.name}</Text>
            {!!a.severity && <View style={[s.badge, a.severity === 'severe' && s.badgeSevere]}><Text style={[s.badgeText, a.severity === 'severe' && s.badgeSevereText]}>{T.severity[a.severity]}</Text></View>}</View>
          {!!a.reaction && <Text style={ui.body}>{a.reaction}</Text>}
        </View>) : <Text style={ui.body}>{T.none}</Text>}
      </Section>}
      {show('medications') && <Section title={T.medications} icon={MEDICATION_ICON}>
        {passport.medications.length ? passport.medications.map((m, i) => <View key={i} style={s.entry}>
          <Text style={s.entryName}>{m.name}</Text>
          {!!(m.dose || m.how_often) && <Text style={ui.body}>{[m.dose, m.how_often].filter(Boolean).join(' · ')}</Text>}
        </View>) : <Text style={ui.body}>{T.none}</Text>}
      </Section>}
      {show('conditions') && <Section title={T.conditions} icon="clipboard">
        {passport.conditions.length ? passport.conditions.map((c, i) => <View key={i} style={s.entry}>
          <Text style={s.entryName}>{c.name}</Text>{!!c.note && <Text style={ui.body}>{c.note}</Text>}
        </View>) : <Text style={ui.body}>{T.none}</Text>}
      </Section>}
      {show('contacts') && <Section title={T.contacts} icon="phone">
        {passport.contacts.length ? passport.contacts.map((c, i) => <View key={i} style={s.entry}>
          <Text style={s.entryName}>{c.name}{c.relation ? ' · ' + c.relation : ''}</Text>
          <Text selectable style={ui.body}>{c.phone}</Text>
          {calling === c.phone + i ? <View style={s.confirm}>
            <Text accessibilityRole="alert" style={ui.body}>{tr('Call {name} on {phone}?', { name: c.name, phone: c.phone })}</Text>
            <View style={s.row}><Button title={tr('Call')} icon="phone" onPress={() => { setCalling(null); Linking.openURL(telUrl(c.phone)).catch(() => setCallError(true)); }} />
              <Button title={tr('Cancel')} secondary onPress={() => setCalling(null)} /></View>
          </View> : <Button title={tr('Call {name}', { name: c.name })} icon="phone" secondary onPress={() => { setCallError(false); setCalling(c.phone + i); }} />}
        </View>) : <Text style={ui.body}>{T.none}</Text>}
        {!!callError && <Text accessibilityRole="alert" style={ui.caption}>{tr('The phone app could not open on this device.')}</Text>}
      </Section>}
      {show('notes') && !!passport.notes.trim() && <Section title={T.notes} icon="file-text"><Text style={ui.body}>{passport.notes}</Text></Section>}
      <Text style={s.disclaimer}>{T.disclaimer}{updatedAt ? ' ' + tr('Last updated {date}.', { date: formatDate(updatedAt) }) : ''}</Text>
    </View>
  </View>;
}
// The brand ribbon behind the card header: navy → sky → mint (deepened stops, white text passes AA),
// with a thin bright ribbon line along the bottom edge. Identical in light and dark.
function RibbonBand() {
  const t = useTheme(), id = useSvgId('band'), line = useSvgId('bandLine');
  return <Svg style={StyleSheet.absoluteFill} width="100%" height="100%" preserveAspectRatio="none" viewBox="0 0 100 100">
    <Defs>
      <LinearGradient id={id} x1="0" y1="0" x2="1" y2="1">
        {t.brand.band.map((c, i) => <Stop key={c} offset={String(i / (t.brand.band.length - 1))} stopColor={c} />)}
      </LinearGradient>
      <LinearGradient id={line} x1="0" y1="0" x2="1" y2="0"><Stop offset="0" stopColor={t.brand.sky} /><Stop offset="1" stopColor={t.brand.mint} /></LinearGradient>
    </Defs>
    <Rect x="0" y="0" width="100" height="100" fill={`url(#${id})`} />
    <Rect x="0" y="97" width="100" height="3" fill={`url(#${line})`} />
  </Svg>;
}
function Section({ title, icon, children }: { title: string; icon: IconName; children: React.ReactNode }) {
  const s = useStyles();
  return <View style={s.section}>
    <View style={s.sectionHead}><Icon name={icon} size={15} /><Text accessibilityRole="header" style={s.sectionTitle}>{title.toUpperCase()}</Text></View>
    {children}
  </View>;
}

function PassportEditor({ userId, initial, documents, setDocuments, service, onDone, onUnavailable }: {
  userId: string; initial: PassportFields; documents: PassportDocument[]; setDocuments: (d: PassportDocument[]) => void;
  service: ReturnType<typeof passportService>; onDone: (saved: PassportFields | null, at: string | null) => void; onUnavailable: () => void;
}) {
  const ui = useUI(), s = useStyles();
  const [draft, setDraft] = useState<PassportFields>(initial);
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  const [titles, setTitles] = useState<Record<string, string>>({});
  const [picking, setPicking] = useState<Supports | null>(null);
  async function run(action: () => Promise<void>) {
    setBusy(true); setError('');
    try { await action(); } catch (e) { if (e instanceof PassportUnavailable) onUnavailable(); else setError(e instanceof Error ? e.message : tr('That did not save.')); }
    finally { setBusy(false); }
  }
  const update = <K extends keyof PassportFields>(key: K, value: PassportFields[K]) => setDraft({ ...draft, [key]: value });
  return <>
    <Card style={s.editCard}>
      <Text accessibilityRole="header" style={ui.heading}>{T.bloodGroup}</Text>
      <Text style={ui.caption}>{tr('Shown as “{label}” unless you link a supporting document from your Vault below.', { label: T.selfReported })}</Text>
      <View style={s.chips}>{[null, ...BLOOD_GROUPS].map(g => <MotionPressable key={g ?? 'none'} accessibilityRole="radio" accessibilityState={{ checked: draft.blood_group === g }}
        accessibilityLabel={g ?? tr('Not set')} onPress={() => update('blood_group', g)} style={[s.chip, draft.blood_group === g && s.chipOn]}>
        <Text style={[s.chipText, draft.blood_group === g && s.chipTextOn]}>{g ?? tr('Not set')}</Text></MotionPressable>)}</View>
    </Card>
    <AllergyEditor value={draft.allergies} onChange={v => update('allergies', v)} disabled={busy} />
    <SimpleListEditor title={T.medications} addLabel={tr('Add a medication')} value={draft.medications} onChange={v => update('medications', v)} disabled={busy}
      fields={[{ key: 'name', label: tr('Medication name'), max: 120 }, { key: 'dose', label: tr('Dose, as written on the label (optional)'), max: 120 }, { key: 'how_often', label: tr('How often (optional)'), max: 120 }]} />
    <SimpleListEditor title={T.conditions} addLabel={tr('Add a condition')} value={draft.conditions} onChange={v => update('conditions', v)} disabled={busy}
      fields={[{ key: 'name', label: tr('Condition, as your doctor named it'), max: 160 }, { key: 'note', label: tr('Note (optional)'), max: 200 }]} />
    <SimpleListEditor title={T.contacts} addLabel={tr('Add a contact')} value={draft.contacts} onChange={v => update('contacts', v as Contact[])} disabled={busy}
      fields={[{ key: 'name', label: tr('Name'), max: 120 }, { key: 'relation', label: tr('Relation (optional)'), max: 60 }, { key: 'phone', label: tr('Phone'), max: 40, phone: true }]} />
    <Card style={s.editCard}>
      <FormField label={tr('{field} (optional)', { field: T.notes })} value={draft.notes} onChangeText={v => update('notes', v)} maxLength={2000} multiline editable={!busy} style={{ minHeight: 90 }} />
    </Card>
    <Card style={s.editCard}>
      <Text accessibilityRole="header" style={ui.heading}>{tr('Supporting documents')}</Text>
      <Text style={ui.caption}>{tr('Optional. Link documents from your Medical Vault (for example a blood group card). Only a link is saved; titles show after you unlock the Vault here.')}</Text>
      {documents.map(d => <View key={d.id} style={s.linkRow}>
        <Icon name="file-text" size={16} />
        <View style={s.flex}><Text style={[ui.body, s.strong]}>{titles[d.document_id] ?? tr('Medical Vault document')}</Text><Text style={ui.caption}>{tr('Supports: {what}', { what: tr(SUPPORT_LABELS[d.supports]) })}</Text></View>
        <IconButton label={tr('Remove link')} icon="trash-2" disabled={busy} onPress={() => void run(async () => { await service.unlink(d.id); setDocuments(documents.filter(x => x.id !== d.id)); })} />
      </View>)}
      {!picking ? <View style={s.chips}>{SUPPORTS.map(k => <MotionPressable key={k} accessibilityRole="button" accessibilityLabel={tr('Link a document for {what}', { what: tr(SUPPORT_LABELS[k]) })}
        disabled={busy} onPress={() => setPicking(k)} style={s.chip}><Icon name="plus" size={13} /><Text style={s.chipText}>{tr(SUPPORT_LABELS[k])}</Text></MotionPressable>)}</View>
        : <VaultPicker userId={userId} note={tr('Only a link is saved to your Health Passport. The document stays in your Vault and is never sent to Medi AI.')} disabled={busy}
          linkedIds={documents.filter(d => d.supports === picking).map(d => d.document_id)} onTitles={next => setTitles({ ...titles, ...next })}
          onPick={doc => run(async () => { const link = await service.link(doc.id, picking); setDocuments([...documents, link]); })} onClose={() => setPicking(null)} />}
    </Card>
    {!!error && <Text accessibilityRole="alert" style={s.error}>{error}</Text>}
    <Button title={tr('Save Health Passport')} icon="check" loading={busy} onPress={() => void run(async () => { const p = await service.save(draft); onDone(draft, p.updated_at); })} />
    <Button title={tr('Cancel')} secondary disabled={busy} onPress={() => onDone(null, null)} />
  </>;
}

function AllergyEditor({ value, onChange, disabled }: { value: Allergy[]; onChange: (v: Allergy[]) => void; disabled: boolean }) {
  const ui = useUI(), s = useStyles();
  const set = (i: number, patch: Partial<Allergy>) => onChange(value.map((a, j) => j === i ? { ...a, ...patch } : a));
  return <Card style={s.editCard}>
    <Text accessibilityRole="header" style={ui.heading}>{T.allergies}</Text>
    {value.map((a, i) => <View key={i} style={s.item}>
      <FormField label={tr('Allergy')} value={a.name} onChangeText={v => set(i, { name: v })} maxLength={120} editable={!disabled} />
      <FormField label={tr('Reaction (optional)')} value={a.reaction ?? ''} onChangeText={v => set(i, { reaction: v })} maxLength={200} editable={!disabled} />
      <Text style={ui.caption}>{tr('Severity, as you were told')}</Text>
      <View style={s.chips}>{SEVERITIES.map(k => <MotionPressable key={k} accessibilityRole="radio" accessibilityState={{ checked: (a.severity ?? 'unknown') === k }}
        accessibilityLabel={T.severity[k]} disabled={disabled} onPress={() => set(i, { severity: k })} style={[s.chip, (a.severity ?? 'unknown') === k && s.chipOn]}>
        <Text style={[s.chipText, (a.severity ?? 'unknown') === k && s.chipTextOn]}>{T.severity[k]}</Text></MotionPressable>)}</View>
      <Button title={tr('Remove allergy')} icon="trash-2" secondary disabled={disabled} onPress={() => onChange(value.filter((_, j) => j !== i))} />
    </View>)}
    {value.length < MAX_ENTRIES && <Button title={tr('Add an allergy')} icon="plus" secondary disabled={disabled} onPress={() => onChange([...value, { name: '', severity: 'unknown' }])} />}
  </Card>;
}

type FieldSpec = { key: string; label: string; max: number; phone?: boolean };
function SimpleListEditor<T extends { name: string }>({ title, addLabel, value, onChange, fields, disabled }: {
  title: string; addLabel: string; value: T[]; onChange: (v: T[]) => void; fields: FieldSpec[]; disabled: boolean;
}) {
  const ui = useUI(), s = useStyles();
  const rows = value as unknown as Record<string, string>[];
  return <Card style={s.editCard}>
    <Text accessibilityRole="header" style={ui.heading}>{title}</Text>
    {rows.map((row, i) => <View key={i} style={s.item}>
      {fields.map(f => <FormField key={f.key} label={f.label} value={row[f.key] ?? ''} maxLength={f.max} editable={!disabled}
        keyboardType={f.phone ? 'phone-pad' : 'default'} onChangeText={v => onChange(rows.map((r, j) => j === i ? { ...r, [f.key]: v } : r) as unknown as T[])} />)}
      <Button title={tr('Remove')} icon="trash-2" secondary disabled={disabled} onPress={() => onChange(value.filter((_, j) => j !== i))} />
    </View>)}
    {value.length < MAX_ENTRIES && <Button title={addLabel} icon="plus" secondary disabled={disabled}
      onPress={() => onChange([...rows, Object.fromEntries(fields.map(f => [f.key, '']))] as unknown as T[])} />}
  </Card>;
}

const useStyles = makeStyles(t => ({
  card: { borderRadius: t.radius.card, borderWidth: 1, borderColor: t.color.border, backgroundColor: t.color.surface, overflow: 'hidden' },
  band: { backgroundColor: t.brand.band[0], padding: 20, paddingBottom: 22, gap: 6, overflow: 'hidden' },
  bandRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  bandTitle: { color: t.brand.onBand, fontSize: 12, fontWeight: '800', letterSpacing: 1.6 },
  name: { color: t.brand.onBand, fontSize: 26, fontWeight: '800', letterSpacing: -0.5 },
  bandMeta: { color: t.brand.onBand, fontSize: 14 },
  body: { padding: 20, gap: 20 },
  bloodRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 },
  bloodBox: { gap: 2 },
  bloodLabel: { color: t.color.muted, fontSize: 12, fontWeight: '700', letterSpacing: 1 },
  blood: { color: t.color.text, fontSize: 40, fontWeight: '800', letterSpacing: -1 },
  section: { gap: 10, paddingTop: 16, borderTopWidth: 1, borderColor: t.color.border },
  sectionHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  sectionTitle: { color: t.color.accent, fontSize: 12, fontWeight: '800', letterSpacing: 1.4 },
  entry: { gap: 4 },
  entryHead: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8 },
  entryName: { color: t.color.text, fontSize: 17, fontWeight: '700' },
  badge: { paddingHorizontal: 10, paddingVertical: 3, borderRadius: t.radius.pill, backgroundColor: t.color.elevated },
  badgeText: { color: t.color.text, fontSize: 12, fontWeight: '700' },
  badgeSevere: { backgroundColor: t.color.errorSurface, borderWidth: 1, borderColor: t.color.errorBorder },
  badgeSevereText: { color: t.color.error },
  confirm: { gap: 8, padding: 12, borderRadius: t.radius.sm, backgroundColor: t.color.elevated },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  disclaimer: { color: t.color.muted, fontSize: 12, lineHeight: 18, paddingTop: 12, borderTopWidth: 1, borderColor: t.color.border },
  editCard: { gap: 12 },
  item: { gap: 10, paddingBottom: 14, borderBottomWidth: 1, borderColor: t.color.border },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { minHeight: 40, minWidth: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingHorizontal: 12, borderRadius: t.radius.pill, borderWidth: 1, borderColor: t.color.border, backgroundColor: t.color.surface },
  chipOn: { borderColor: t.color.accent, backgroundColor: t.color.accentSurface },
  chipText: { color: t.color.text, fontSize: 14 },
  chipTextOn: { color: t.color.accent, fontWeight: '700' },
  linkRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  flex: { flex: 1, minWidth: 0 }, strong: { color: t.color.text },
  error: { color: t.color.error, fontSize: 14, lineHeight: 20 },
}));
