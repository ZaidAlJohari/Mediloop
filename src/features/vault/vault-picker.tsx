// Pick documents from the Medical Vault without leaving the current screen. Requires the Vault PIN
// (server-checked), lists the user's own ready documents, and locks the Vault again on "Done"
// and whenever this picker closes or unmounts. The caller stores document ids only; titles are
// handed back for display during this unlocked session and are never saved elsewhere.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Text, View } from 'react-native';
import { Button, Chip, Icon, useUI } from '@/design/primitives';
import { MotionPressable } from '@/design/motion';
import { makeStyles } from '@/design/theme';
import { FEATURE_ICONS } from '@/design/ux-model';
import { FormField } from '@/components/auth/auth-ui';
import { formatDate } from '@/lib/format-date';
import type { MedicalDocument } from './vault-model';
import { vaultService } from './vault-service';
import { tr, trValue } from '@/i18n';

export function VaultPicker({ userId, linkedIds, onPick, onTitles, onClose, disabled = false, note }: {
  userId: string; linkedIds: readonly string[]; onPick: (doc: MedicalDocument) => Promise<unknown> | void;
  onTitles?: (titles: Record<string, string>) => void; onClose: () => void; disabled?: boolean; note?: string;
}) {
  const ui = useUI(), s = useStyles();
  const vault = useMemo(() => vaultService(userId), [userId]);
  const [pin, setPin] = useState(''), [docs, setDocs] = useState<MedicalDocument[] | null>(null);
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  const unlocked = useRef(false);
  useEffect(() => () => { if (unlocked.current) void vault.pin('lock').catch(() => {}); }, [vault]);
  async function unlock() {
    setBusy(true); setError('');
    try {
      const result = await vault.pin('unlock', pin);
      setPin('');
      if (result !== 'unlocked') throw new Error(result === 'incorrect' ? tr('That PIN is not correct.') : result === 'setup' ? tr('Set up your Medical Vault first.') : result === 'throttled' ? tr('Too many attempts. Try again later.') : tr('The Vault could not be unlocked. Try again.'));
      unlocked.current = true;
      const list = await vault.list();
      onTitles?.(Object.fromEntries(list.map(d => [d.id, d.title])));
      setDocs(list.filter(d => d.upload_status === 'ready'));
    } catch (e) { setError(e instanceof Error ? e.message : tr('The Vault could not be unlocked.')); }
    finally { setBusy(false); }
  }
  async function done() {
    if (unlocked.current) { unlocked.current = false; await vault.pin('lock').catch(() => {}); }
    onClose();
  }
  const blocked = busy || disabled;
  return <View style={s.box}>
    {docs === null ? <>
      <Text style={ui.heading}>{tr('Unlock your Medical Vault')}</Text>
      <Text style={ui.caption}>{note ?? tr('Only a link is saved. The document stays in your Vault and is never sent to Medi AI.')}</Text>
      <FormField label={tr('Vault PIN')} value={pin} onChangeText={setPin} secureTextEntry keyboardType="number-pad" maxLength={12} autoComplete="off" editable={!blocked} />
      {!!error && <Text accessibilityRole="alert" style={s.error}>{error}</Text>}
      <View style={s.row}><Button title={tr('Unlock')} icon={FEATURE_ICONS.vault} loading={busy} disabled={blocked || !/^\d{6,12}$/.test(pin)} onPress={() => void unlock()} />
        <Button title={tr('Cancel')} secondary disabled={busy} onPress={() => void done()} /></View>
    </> : <>
      <Text style={ui.heading}>{tr('Choose documents')}</Text>
      {!docs.length && <Text style={ui.body}>{tr('Your Vault has no documents yet.')}</Text>}
      {docs.map(d => { const linked = linkedIds.includes(d.id);
        return <MotionPressable key={d.id} accessibilityRole="button" accessibilityLabel={linked ? tr('Linked: {title}', { title: d.title }) : tr('Link {title}', { title: d.title })}
          accessibilityState={{ disabled: linked || blocked }} disabled={linked || blocked} onPress={() => void onPick(d)} style={[s.doc, linked && s.done]}>
          <Icon name={linked ? 'check' : 'file-text'} size={18} />
          <View style={s.flex}><Text style={[ui.body, s.strong]}>{d.title}</Text><Text style={ui.caption}>{trValue(d.category)}{d.document_date ? ' · ' + formatDate(d.document_date) : ''}</Text></View>
          {!linked && <Chip label={tr('ADD')} accent />}
        </MotionPressable>; })}
      <Button title={tr('Done and lock Vault')} icon="check" secondary disabled={busy} onPress={() => void done()} />
    </>}
  </View>;
}
const useStyles = makeStyles(t => ({
  box: { gap: 12, padding: 14, borderRadius: t.radius.sm, borderWidth: 1, borderColor: t.color.accentBorder, backgroundColor: t.color.accentSurface },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  doc: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 48 },
  done: { opacity: 0.6 }, flex: { flex: 1, minWidth: 0 }, strong: { color: t.color.text },
  error: { color: t.color.error, fontSize: 14, lineHeight: 20 },
}));
