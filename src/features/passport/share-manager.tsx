// Owner-side sharing for the Health Passport: choose sections and expiry, get a QR code and link
// (shown once; only a hash is stored), see active links with expiry and views, revoke any time.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Platform, Share as NativeShare, Text, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import QRCode from 'react-native-qrcode-svg';
import { Button, Card, Icon, useUI } from '@/design/primitives';
import { MotionPressable } from '@/design/motion';
import { makeStyles } from '@/design/theme';
import { SHARE_ICON } from '@/design/ux-model';
import { getDataClient } from '@/lib/supabase';
import { formatDateTime } from '@/lib/format-date';
import { ltr, tr } from '@/i18n';
import { requireAccount } from '@/lib/guest-mode';
import { createShareService, SharingUnavailable } from './share-api';
import { DEFAULT_SECTIONS, EXPIRY_HOURS, EXPIRY_LABELS, isActive, SECTION_LABELS, SHARE_SECTIONS, shareOrigin, shareUrl, type ExpiryHours, type Share, type ShareSection } from './share-model';

/** On web, links point at the MediLoop site in use (production or a preview); native uses production. */
const currentOrigin = () => Platform.OS === 'web' && typeof window !== 'undefined' ? window.location.origin : null;

export function ShareManager({ userId }: { userId: string }) {
  const ui = useUI(), s = useStyles();
  const service = useMemo(() => createShareService(userId, getDataClient()), [userId]);
  const [shares, setShares] = useState<Share[] | null>(null);
  const [unavailable, setUnavailable] = useState(false);
  const [composing, setComposing] = useState(false);
  const [sections, setSections] = useState<ShareSection[]>([...DEFAULT_SECTIONS]);
  const [hours, setHours] = useState<ExpiryHours>(24);
  const [created, setCreated] = useState<{ url: string; expires_at: string } | null>(null);
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [notice, setNotice] = useState('');
  const load = useCallback(async () => {
    try { setShares(await service.list()); } catch (e) { if (e instanceof SharingUnavailable) setUnavailable(true); else setError(e instanceof Error ? e.message : ''); }
  }, [service]);
  useEffect(() => {
    let active = true;
    service.list().then(r => { if (active) setShares(r); })
      .catch(e => { if (!active) return; if (e instanceof SharingUnavailable) setUnavailable(true); else setError(e instanceof Error ? e.message : ''); });
    return () => { active = false; };
  }, [service]);
  async function run(action: () => Promise<void>) {
    setBusy(true); setError(''); setNotice('');
    try { await action(); } catch (e) { if (e instanceof SharingUnavailable) setUnavailable(true); else setError(e instanceof Error ? e.message : tr('That did not work. Try again.')); }
    finally { setBusy(false); }
  }
  const [now] = useState(() => Date.now());
  const active = (shares ?? []).filter(x => isActive(x, now));
  if (unavailable) return <Card style={s.card}>
    <View style={s.head}><Icon name={SHARE_ICON} size={18} /><Text style={ui.heading}>{tr('Share')}</Text></View>
    <Text style={ui.body}>{tr('Sharing is not available yet. It arrives in MediLoop’s next update.')}</Text>
  </Card>;
  return <Card style={s.card}>
    <View style={s.head}><Icon name={SHARE_ICON} size={18} /><Text accessibilityRole="header" style={ui.heading}>{tr('Share with a paramedic or doctor')}</Text></View>
    <Text style={ui.caption}>{tr('Create a time-limited link and QR code. Anyone with the link can see the sections you choose until it expires or you revoke it.')}</Text>
    {created ? <View style={s.created}>
      <Text style={ui.body}>{tr('Show this QR code, or send the link. It is shown only now; MediLoop keeps only a scrambled copy and cannot show it again.')}</Text>
      <View style={s.qr} accessible accessibilityRole="image" accessibilityLabel={tr('QR code for your share link')}>
        <QRCode value={created.url} size={232} color="#000000" backgroundColor="#FFFFFF" ecl="M" />
      </View>
      <Text selectable style={s.link}>{ltr(created.url)}</Text>
      <Text style={ui.caption}>{tr('Expires {date}.', { date: formatDateTime(created.expires_at) })}</Text>
      <View style={s.row}>
        <Button title={tr('Copy link')} icon="copy" secondary onPress={() => void Clipboard.setStringAsync(created.url).then(ok => setNotice(ok ? tr('Copied') : tr('Copy failed. Try again.')))} />
        <Button title={tr('Share link')} icon={SHARE_ICON} secondary onPress={() => void NativeShare.share({ message: created.url }).catch(() => {})} />
        <Button title={tr('Done')} onPress={() => { setCreated(null); setComposing(false); }} />
      </View>
    </View> : !composing ? <Button title={tr('Create share link')} icon={SHARE_ICON} disabled={busy} onPress={() => { if (requireAccount()) setComposing(true); }} /> : <View style={s.compose}>
      <Text style={ui.heading}>{tr('What to include')}</Text>
      {SHARE_SECTIONS.map(k => { const on = sections.includes(k);
        return <MotionPressable key={k} accessibilityRole="checkbox" accessibilityState={{ checked: on }} accessibilityLabel={tr(SECTION_LABELS[k])}
          onPress={() => setSections(on ? sections.filter(x => x !== k) : [...sections, k])} style={s.check}>
          <Icon name={on ? 'check-square' : 'square'} size={20} /><Text style={[ui.body, s.flex]}>{tr(SECTION_LABELS[k])}</Text></MotionPressable>; })}
      <Text style={ui.heading}>{tr('Link expires after')}</Text>
      <View accessibilityRole="radiogroup" style={s.row}>{EXPIRY_HOURS.map(h => <MotionPressable key={h} accessibilityRole="radio" accessibilityState={{ checked: hours === h }}
        onPress={() => setHours(h)} style={[s.chip, hours === h && s.chipOn]}><Text style={[s.chipText, hours === h && s.chipTextOn]}>{tr(EXPIRY_LABELS[h])}</Text></MotionPressable>)}</View>
      <View style={s.row}>
        <Button title={tr('Create link')} icon="check" loading={busy} disabled={!sections.length} onPress={() => void run(async () => {
          const r = await service.create(sections, hours); setCreated({ url: shareUrl(r.token, shareOrigin(currentOrigin())), expires_at: r.expires_at }); await load(); })} />
        <Button title={tr('Cancel')} secondary disabled={busy} onPress={() => setComposing(false)} />
      </View>
    </View>}
    {!!error && <Text accessibilityRole="alert" style={s.error}>{error}</Text>}
    {!!notice && <Text accessibilityLiveRegion="polite" style={ui.caption}>{notice}</Text>}
    <Text style={ui.heading}>{tr('Active links')}</Text>
    {shares === null ? <Text style={ui.caption}>{tr('Loading…')}</Text> : !active.length ? <Text style={ui.body}>{tr('No active links.')}</Text>
      : active.map(x => <View key={x.id} style={s.share}>
        <View style={s.flex}>
          <Text style={[ui.body, s.strong]}>{x.sections.map(k => tr(SECTION_LABELS[k])).join(' · ')}</Text>
          <Text style={ui.caption}>{tr('Expires {date}', { date: formatDateTime(x.expires_at) })} · {x.view_count === 1 ? tr('Viewed once') : tr('Views: {n}', { n: x.view_count })}</Text>
        </View>
        <Button title={tr('Revoke')} destructive disabled={busy} onPress={() => void run(async () => { await service.revoke(x.id); setNotice(tr('Link revoked. It stops working immediately.')); await load(); })} />
      </View>)}
  </Card>;
}
const useStyles = makeStyles(t => ({
  card: { gap: 12 }, head: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  created: { gap: 12, alignItems: 'stretch' },
  qr: { alignSelf: 'center', padding: 16, backgroundColor: '#FFFFFF', borderRadius: t.radius.sm },
  link: { color: t.color.text, fontSize: 13, textAlign: 'center' },
  compose: { gap: 10 }, check: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 }, flex: { flex: 1, minWidth: 0 }, strong: { color: t.color.text },
  chip: { minHeight: 40, paddingHorizontal: 12, borderRadius: t.radius.pill, borderWidth: 1, borderColor: t.color.border, backgroundColor: t.color.surface, justifyContent: 'center' },
  chipOn: { borderColor: t.color.accent, backgroundColor: t.color.accentSurface }, chipText: { color: t.color.text, fontSize: 14 }, chipTextOn: { color: t.color.accent, fontWeight: '700' },
  share: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8, borderTopWidth: 1, borderColor: t.color.border },
  error: { color: t.color.error, fontSize: 14 },
}));
