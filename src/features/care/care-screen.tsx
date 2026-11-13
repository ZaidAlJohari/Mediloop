// Care Circle v1: share read-only views with trusted adults who have their own MediLoop account.
// Owner: invite (code), choose views per person (default none), revoke any time.
// Member: see who shares with them and what, clearly labelled as that person's data; leave any time.
import { useCallback, useMemo, useState } from 'react';
import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import { Share as NativeShare, Text, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { Button, Card, Chip, Icon, useUI } from '@/design/primitives';
import { MotionPressable } from '@/design/motion';
import { makeStyles } from '@/design/theme';
import { FEATURE_ICONS } from '@/design/ux-model';
import { LoopLoader } from '@/design/loop';
import { FormField } from '@/components/auth/auth-ui';
import { FeaturePage } from '@/features/community/feature-page';
import { PassportCard } from '@/features/passport/passport-screen';
import { EMPTY_PASSPORT, type PassportFields } from '@/features/passport/passport-model';
import { getDataClient } from '@/lib/supabase';
import { formatDateTime } from '@/lib/format-date';
import { ltr, tr } from '@/i18n';
import { CARE_SCOPES, CareUnavailable, createCareService, SCOPE_LABELS, type CareAppointment, type CareScope, type Member, type SharedWithMe } from './care-api';

export function CareCircleScreen() {
  const ui = useUI(), s = useStyles();
  const service = useMemo(() => createCareService(getDataClient()), []);
  const params = useLocalSearchParams<{ code?: string }>();
  const [members, setMembers] = useState<Member[] | null>(null);
  const [shared, setShared] = useState<SharedWithMe[] | null>(null);
  const [unavailable, setUnavailable] = useState(false);
  const [invite, setInvite] = useState<{ code: string; expires_at: string } | null>(null);
  const [code, setCode] = useState(typeof params.code === 'string' ? params.code : '');
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [notice, setNotice] = useState('');
  const load = useCallback(async () => {
    try { const [m, w] = await Promise.all([service.members(), service.sharedWithMe()]); setMembers(m); setShared(w); }
    catch (e) { if (e instanceof CareUnavailable) setUnavailable(true); else setError(e instanceof Error ? e.message : ''); }
  }, [service]);
  useFocusEffect(useCallback(() => {
    let active = true;
    Promise.all([service.members(), service.sharedWithMe()]).then(([m, w]) => { if (active) { setMembers(m); setShared(w); } })
      .catch(e => { if (!active) return; if (e instanceof CareUnavailable) setUnavailable(true); else setError(e instanceof Error ? e.message : ''); });
    return () => { active = false; };
  }, [service]));
  async function run(action: () => Promise<void>, done?: string) {
    setBusy(true); setError(''); setNotice('');
    try { await action(); if (done) setNotice(done); await load(); }
    catch (e) { if (e instanceof CareUnavailable) setUnavailable(true); else setError(e instanceof Error ? e.message : tr('That did not work. Try again.')); }
    finally { setBusy(false); }
  }
  return <FeaturePage title={tr('Care Circle')} subtitle={tr('Share read-only views with people you trust')} icon={FEATURE_ICONS.careCircle}>
    <Text style={ui.caption}>{tr('For adults with their own MediLoop account. Read-only: no one can change your information. MediLoop does not support managing someone else’s account or children’s accounts in this version.')}</Text>
    {unavailable ? <Card style={s.card}><Text style={ui.heading}>{tr('Not available yet')}</Text><Text style={ui.body}>{tr('Care Circle arrives in MediLoop’s next update.')}</Text></Card>
      : members === null || shared === null ? (error ? <Text accessibilityRole="alert" style={s.error}>{error}</Text> : <LoopLoader size={44} label={tr('Loading')} />) : <>
      {!!error && <Text accessibilityRole="alert" style={s.error}>{error}</Text>}
      {!!notice && <Text accessibilityLiveRegion="polite" style={s.notice}>{notice}</Text>}
      <Card style={s.card}>
        <Text accessibilityRole="header" style={ui.heading}>{tr('People who can see my information')}</Text>
        {!members.length && <Text style={ui.body}>{tr('No one yet.')}</Text>}
        {members.map(m => <View key={m.id} style={s.person}>
          <Text style={[ui.body, s.strong]}>{m.member_name || tr('A MediLoop user')}</Text>
          <Text style={ui.caption}>{m.member_email_masked ? ltr(m.member_email_masked) : tr('Email not available')}</Text>
          {!m.identity_confirmed ? <View style={s.box}>
            <Text style={ui.body}>{tr('Check this is the person you invited before sharing anything. If you don’t recognise the name or email, remove them.')}</Text>
            <Button title={tr('Yes, I know this person')} icon="check" disabled={busy} onPress={() => void run(async () => { await service.confirm(m.id); })} />
          </View> : <Text style={ui.caption}>{tr('Choose what they can see. Nothing is shared until you turn it on.')}</Text>}
          {CARE_SCOPES.map(scope => { const on = m.scopes.includes(scope), locked = busy || !m.identity_confirmed;
            return <MotionPressable key={scope} accessibilityRole="switch" accessibilityState={{ checked: on, disabled: locked }} accessibilityLabel={tr(SCOPE_LABELS[scope])} disabled={locked}
              onPress={() => void run(async () => { await service.setScopes(m.id, on ? m.scopes.filter(x => x !== scope) : [...m.scopes, scope]); })} style={[s.check, locked && { opacity: 0.55 }]}>
              <Icon name={on ? 'check-square' : 'square'} size={20} /><Text style={[ui.body, s.flex]}>{tr(SCOPE_LABELS[scope])}</Text><Chip label={tr('READ-ONLY')} />
            </MotionPressable>; })}
          <Button title={tr('Remove from my Care Circle')} destructive disabled={busy} onPress={() => void run(async () => { await service.revoke(m.id); }, tr('Removed. Their access ended immediately.'))} />
        </View>)}
        {invite ? <View style={s.box}>
          <Text style={ui.body}>{tr('Send this code to the person you trust. They enter it in their own MediLoop app under Care Circle. It works once and is shown only now.')}</Text>
          <Text selectable style={s.code}>{ltr(invite.code)}</Text>
          <Text style={ui.caption}>{tr('Expires {date}.', { date: formatDateTime(invite.expires_at) })}</Text>
          <View style={s.row}>
            <Button title={tr('Copy code')} icon="copy" secondary onPress={() => void Clipboard.setStringAsync(invite.code).then(ok => setNotice(ok ? tr('Copied') : tr('Copy failed. Try again.')))} />
            <Button title={tr('Share code')} icon="share-2" secondary onPress={() => void NativeShare.share({ message: tr('Join my MediLoop Care Circle with this code: {code}', { code: invite.code }) }).catch(() => {})} />
            <Button title={tr('Done')} onPress={() => setInvite(null)} />
          </View>
        </View> : <View style={s.row}>
          <Button title={tr('Invite (code valid 24 hours)')} icon="plus" disabled={busy} onPress={() => void run(async () => setInvite(await service.invite(24)))} />
          <Button title={tr('7 days')} secondary disabled={busy} onPress={() => void run(async () => setInvite(await service.invite(168)))} />
        </View>}
      </Card>
      <Card style={s.card}>
        <Text accessibilityRole="header" style={ui.heading}>{tr('Shared with me')}</Text>
        {!shared.length && <Text style={ui.body}>{tr('No one has shared with you yet.')}</Text>}
        {shared.map(w => <SharedPerson key={w.id} entry={w} service={service} busy={busy}
          onLeave={() => void run(async () => { await service.leave(w.id); }, tr('You left their Care Circle.'))} />)}
        <View style={s.row}>
          <Text style={[ui.caption, s.full]}>{tr('When you join, the person who invited you sees your name and a masked version of your email (for example m***@gmail.com), so they can check it is you.')}</Text>
          <View style={s.flex}><FormField label={tr('Join with a code')} value={code} onChangeText={setCode} autoCapitalize="none" autoCorrect={false} maxLength={40} editable={!busy} /></View>
          <Button title={tr('Join')} disabled={busy || !code.trim()} onPress={() => void run(async () => { const r = await service.accept(code); setCode('');
            setNotice(r.ownerName ? tr('You joined {name}’s Care Circle. They choose what you can see.', { name: r.ownerName }) : tr('You joined their Care Circle. They choose what you can see.')); })} />
        </View>
      </Card>
    </>}
  </FeaturePage>;
}

function SharedPerson({ entry, service, busy, onLeave }: { entry: SharedWithMe; service: ReturnType<typeof createCareService>; busy: boolean; onLeave: () => void }) {
  const ui = useUI(), s = useStyles();
  const name = entry.owner_name || tr('A MediLoop user');
  const [view, setView] = useState<{ kind: CareScope; appts?: CareAppointment[]; passport?: Record<string, unknown> | null } | null>(null);
  const [err, setErr] = useState('');
  async function open(kind: CareScope) {
    setErr('');
    try { setView(kind === 'appointments' ? { kind, appts: await service.appointments(entry.owner_id) } : { kind, passport: await service.passport(entry.owner_id) }); }
    catch (e) { setErr(e instanceof Error ? e.message : ''); }
  }
  return <View style={s.person}>
    <Text style={[ui.body, s.strong]}>{name}</Text>
    {!entry.scopes.length ? <Text style={ui.caption}>{tr('{name} has not shared any views with you yet.', { name })}</Text>
      : <View style={s.row}>{entry.scopes.map(k => <Button key={k} title={tr(SCOPE_LABELS[k])} secondary onPress={() => void open(k)} />)}</View>}
    {!!err && <Text accessibilityRole="alert" style={s.error}>{err}</Text>}
    {!!view && <View style={s.box}>
      <Text style={s.owner}>{tr('{name}’s information · read-only', { name })}</Text>
      {view.kind === 'appointments' ? (view.appts?.length ? view.appts.map((a, i) => <View key={i} style={s.appt}>
          <Text style={[ui.body, s.strong]}>{a.provider}</Text><Text style={ui.caption}>{formatDateTime(a.starts_at)}{a.facility ? ' · ' + a.facility : ''}</Text></View>)
        : <Text style={ui.body}>{tr('No upcoming appointments shared.')}</Text>)
        : view.passport ? <PassportCard owner={{ name, dob: null }} updatedAt={typeof view.passport.updated_at === 'string' ? view.passport.updated_at : null}
            only={['blood_group', 'allergies', 'medications', 'conditions', 'contacts']} documents={view.passport.blood_group_documented === true ? [{ supports: 'blood_group' }] : []}
            passport={{ ...EMPTY_PASSPORT, blood_group: (view.passport.blood_group ?? null) as PassportFields['blood_group'], allergies: (view.passport.allergies ?? []) as PassportFields['allergies'],
              medications: (view.passport.medications ?? []) as PassportFields['medications'], conditions: (view.passport.conditions ?? []) as PassportFields['conditions'], contacts: (view.passport.contacts ?? []) as PassportFields['contacts'] }} />
          : <Text style={ui.body}>{tr('No Health Passport shared.')}</Text>}
      <Button title={tr('Close')} secondary onPress={() => setView(null)} />
    </View>}
    <Button title={tr('Leave their Care Circle')} secondary disabled={busy} onPress={onLeave} />
  </View>;
}

const useStyles = makeStyles(t => ({
  card: { gap: 12 }, person: { gap: 8, paddingTop: 12, borderTopWidth: 1, borderColor: t.color.border },
  check: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44 }, row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'flex-end' },
  flex: { flex: 1, minWidth: 160 }, full: { width: '100%' }, strong: { color: t.color.text, fontWeight: '600' },
  box: { gap: 10, padding: 14, borderRadius: t.radius.sm, borderWidth: 1, borderColor: t.color.accentBorder, backgroundColor: t.color.accentSurface },
  code: { color: t.color.text, fontSize: 20, fontWeight: '700', letterSpacing: 1, textAlign: 'center' },
  owner: { color: t.color.accent, fontSize: 13, fontWeight: '800', letterSpacing: 0.6 },
  appt: { gap: 2 }, error: { color: t.color.error, fontSize: 14 }, notice: { color: t.color.mintInk, fontSize: 14, fontWeight: '600' },
}));
