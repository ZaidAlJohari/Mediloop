import { router } from 'expo-router';
import { Text, View } from 'react-native';
import { BrandMark, Wordmark } from '@/design/loop';
import { makeStyles } from '@/design/theme';

import { ActionButton, AuthPage, useAuthStyles } from '@/components/auth/auth-ui';
import { tr } from '@/i18n';

// Only what the app really does today. No claims about integrations or clinical use.
const PROMISES = [
  'Record the readings you take: blood pressure, heart rate, glucose and more.',
  'Find hospitals, clinics and pharmacies near you in the UAE.',
  'Keep medical documents in a private, PIN-locked vault.',
  'Ask Medi AI to explain a term or prepare questions for your doctor.',
] as const;

export default function WelcomeScreen() {
  const s = useSStyles(), styles = useAuthStyles();
  return (
    <AuthPage>
      <View style={s.hero}>
        <BrandMark width={148} />
        <Wordmark size={26} />
      </View>
      <Text style={styles.display}>{tr('Your health.\nConnected.')}</Text>
      <View style={s.list}>
        {PROMISES.map(line => <View key={line} style={s.row}>
          <View style={s.bullet} /><Text style={[styles.subtitle, s.flex]}>{tr(line)}</Text>
        </View>)}
      </View>
      <View style={s.actions}>
        <ActionButton title={tr('Create Account')} onPress={() => router.push('/register')} />
        <ActionButton title={tr('Log In')} secondary onPress={() => router.push('/login')} />
      </View>
      <Text style={s.note}>{tr('MediLoop gives general health information, not medical advice. In an emergency in the UAE, call 998 for an ambulance.')}</Text>
    </AuthPage>
  );
}
const useSStyles = makeStyles(t => ({
  hero: { alignItems: 'flex-start', gap: 14, paddingBottom: 8 },
  list: { gap: 12, paddingVertical: 4 },
  row: { flexDirection: 'row', gap: 12, alignItems: 'flex-start' },
  bullet: { width: 8, height: 8, borderRadius: 4, marginTop: 8, backgroundColor: t.brand.mint },
  flex: { flex: 1 },
  actions: { gap: 12, paddingTop: 8 },
  note: { color: t.color.muted, fontSize: t.type.caption, lineHeight: 18 },
}));
