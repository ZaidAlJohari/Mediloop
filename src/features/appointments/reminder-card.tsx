// Per-appointment reminder (local notification on this phone). Default off. Notification permission
// is requested only after the user turns a reminder on and reads why. Lock-screen text is generic
// unless the user chooses to include the provider name.
import { useEffect, useState } from 'react';
import { Linking, Text, View } from 'react-native';
import { Button, Card, Icon, useUI } from '@/design/primitives';
import { MotionPressable } from '@/design/motion';
import { makeStyles } from '@/design/theme';
import { REMINDER_ICON } from '@/design/ux-model';
import { FormField } from '@/components/auth/auth-ui';
import { tr } from '@/i18n';
import { requireAccount } from '@/lib/guest-mode';
import { formatDateTime } from '@/lib/format-date';
import { CUSTOM_LIMITS, minutesBefore, OFF, prepTriggerAt, triggerAt, type ReminderChoice, type ReminderSetting } from './reminder-model';
import { applyReminder, loadReminders, permission, remindersSupported, requestPermission } from './reminder-service';
import type { Appointment } from './appointment-model';

const LABELS = { off: 'Off', '1d': '1 day before', '2h': '2 hours before', custom: 'Custom' } as const;

export function ReminderCard({ userId, appointment }: { userId: string; appointment: Appointment }) {
  const ui = useUI(), s = useStyles();
  const [setting, setSetting] = useState<ReminderSetting>(OFF);
  const [showProvider, setShowProvider] = useState(false);
  const [explain, setExplain] = useState<ReminderSetting | null>(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [custom, setCustom] = useState('60');
  const [now] = useState(() => new Date());
  useEffect(() => {
    let active = true;
    void loadReminders(userId).then(store => { if (!active) return; const saved = store.byAppointment[appointment.id] ?? OFF;
      setSetting(saved); setShowProvider(store.showProvider); setCustom(String(saved.customMinutes)); });
    return () => { active = false; };
  }, [userId, appointment.id]);
  if (!remindersSupported) return <Card style={s.card}>
    <View style={s.head}><Icon name={REMINDER_ICON} size={18} /><Text accessibilityRole="header" style={ui.heading}>{tr('Reminder')}</Text></View>
    <Text style={ui.caption}>{tr('Reminders work in the MediLoop app on iPhone and Android. They are not available on the web.')}</Text>
  </Card>;
  const upcoming = appointment.status === 'upcoming' && Date.parse(appointment.starts_at) > now.getTime();
  async function save(next: ReminderSetting, provider = showProvider) {
    if (!requireAccount()) return;
    setBusy(true); setMessage('');
    try {
      const wantsNotification = next.choice !== 'off' || next.prep;
      if (wantsNotification && (await permission()) !== 'granted') {
        if (!explain) { setExplain(next); return; }
        setExplain(null);
        if (!(await requestPermission())) { setMessage(tr('Notifications are off for MediLoop. Turn them on in your phone’s Settings to get reminders.')); return; }
      }
      const store = await applyReminder(userId, appointment, next, provider);
      const saved = store.byAppointment[appointment.id] ?? OFF;
      setSetting(saved); setShowProvider(store.showProvider);
      const when = triggerAt(appointment.starts_at, minutesBefore(next));
      setMessage(next.choice !== 'off' && !when ? tr('That time has already passed, so no reminder was set.') : tr('Saved on this phone.'));
    } catch { setMessage(tr('The reminder could not be set. Try again.')); }
    finally { setBusy(false); }
  }
  const when = triggerAt(appointment.starts_at, minutesBefore(setting), now);
  return <Card style={s.card}>
    <View style={s.head}><Icon name={REMINDER_ICON} size={18} /><Text accessibilityRole="header" style={ui.heading}>{tr('Reminder')}</Text></View>
    {!upcoming ? <Text style={ui.caption}>{tr('Reminders are only for upcoming appointments.')}</Text> : <>
      <View accessibilityRole="radiogroup" accessibilityLabel={tr('Reminder')} style={s.chips}>
        {(Object.keys(LABELS) as ReminderChoice[]).map(c => <MotionPressable key={c} accessibilityRole="radio" accessibilityState={{ checked: setting.choice === c, disabled: busy }}
          disabled={busy} onPress={() => void save({ ...setting, choice: c, customMinutes: Number(custom) || 60 })} style={[s.chip, setting.choice === c && s.chipOn]}>
          <Text style={[s.chipText, setting.choice === c && s.chipTextOn]}>{tr(LABELS[c])}</Text></MotionPressable>)}
      </View>
      {setting.choice === 'custom' && <View style={s.row}>
        <View style={s.flex}><FormField label={tr('Minutes before ({min}–{max})', { min: CUSTOM_LIMITS.minMinutes, max: CUSTOM_LIMITS.maxMinutes })} value={custom} onChangeText={setCustom} keyboardType="number-pad" maxLength={5} editable={!busy} /></View>
        <Button title={tr('Save')} secondary disabled={busy || !(Number(custom) >= CUSTOM_LIMITS.minMinutes)} onPress={() => void save({ ...setting, customMinutes: Number(custom) })} />
      </View>}
      <Toggle label={tr('Also remind me to prepare, the day before')} value={setting.prep} disabled={busy || !prepTriggerAt(appointment.starts_at, now)}
        onChange={v => void save({ ...setting, prep: v })} />
      <Toggle label={tr('Show the provider name on the lock screen')} value={showProvider} disabled={busy} onChange={v => void save(setting, v)} />
      <Text style={ui.caption}>{showProvider ? tr('Lock-screen text includes the provider name. It never includes symptoms, notes or documents.')
        : tr('Lock-screen text stays generic: “MediLoop: appointment reminder”.')}</Text>
      {!!when && setting.choice !== 'off' && <Text style={s.status}>{tr('Reminder set for {date}.', { date: formatDateTime(when) })}</Text>}
    </>}
    {!!explain && <View style={s.explain}>
      <Text style={ui.body}>{tr('MediLoop will ask your phone for permission to show reminders. Reminders are created on this phone only; nothing is sent to a server.')}</Text>
      <View style={s.row}><Button title={tr('Continue')} onPress={() => void save(explain)} /><Button title={tr('Not now')} secondary onPress={() => setExplain(null)} /></View>
    </View>}
    {!!message && <Text accessibilityLiveRegion="polite" style={ui.caption}>{message}</Text>}
    {message === tr('Notifications are off for MediLoop. Turn them on in your phone’s Settings to get reminders.') && <Button title={tr('Open settings')} secondary onPress={() => void Linking.openSettings()} />}
  </Card>;
}

function Toggle({ label, value, onChange, disabled }: { label: string; value: boolean; onChange: (v: boolean) => void; disabled: boolean }) {
  const s = useStyles(), ui = useUI();
  return <MotionPressable accessibilityRole="switch" accessibilityLabel={label} accessibilityState={{ checked: value, disabled }} disabled={disabled}
    onPress={() => onChange(!value)} style={[s.toggleRow, disabled && { opacity: 0.6 }]}>
    <Icon name={value ? 'check-square' : 'square'} size={20} /><Text style={[ui.body, s.flex]}>{label}</Text>
  </MotionPressable>;
}
const useStyles = makeStyles(t => ({
  card: { gap: 12 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { minHeight: 40, paddingHorizontal: 12, borderRadius: t.radius.pill, borderWidth: 1, borderColor: t.color.border, backgroundColor: t.color.surface, justifyContent: 'center' },
  chipOn: { borderColor: t.color.accent, backgroundColor: t.color.accentSurface },
  chipText: { color: t.color.text, fontSize: 14 }, chipTextOn: { color: t.color.accent, fontWeight: '700' },
  row: { flexDirection: 'row', alignItems: 'flex-end', gap: 8, flexWrap: 'wrap' }, flex: { flex: 1, minWidth: 140 },
  toggleRow: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44 },
  status: { color: t.color.mintInk, fontSize: 14, fontWeight: '600' },
  explain: { gap: 10, padding: 14, borderRadius: t.radius.sm, borderWidth: 1, borderColor: t.color.accentBorder, backgroundColor: t.color.accentSurface },
}));
