import { router } from 'expo-router';
import { Text, View } from 'react-native';
import { BrandMark, Wordmark } from '@/design/loop';
import { Entrance } from '@/design/motion';
import { makeStyles } from '@/design/theme';

import { ActionButton, AuthPage, LegalLinks } from '@/components/auth/auth-ui';
import { tr } from '@/i18n';

// Calm, centred first impression: mark, one promise, two actions. Only claims the app delivers.
export default function WelcomeScreen() {
  const s = useSStyles();
  return (
    <AuthPage>
      <Entrance animate style={s.hero}>
        <BrandMark width={132} />
        <Wordmark size={28} />
      </Entrance>
      <Entrance animate style={s.copy}>
        <Text accessibilityRole="header" style={s.headline}>{tr('Your health.\nConnected.')}</Text>
        <Text style={s.lead}>{tr('Your readings, appointments and documents in one calm place.')}</Text>
      </Entrance>
      <Entrance animate style={s.actions}>
        <ActionButton title={tr('Create Account')} onPress={() => router.push('/register')} />
        <ActionButton title={tr('Log In')} secondary onPress={() => router.push('/login')} />
      </Entrance>
      <Text style={s.note}>{tr('General health information, not medical advice. Emergency in the UAE: 998.')}</Text>
      <LegalLinks />
    </AuthPage>
  );
}
const useSStyles = makeStyles(t => ({
  hero: { alignItems: 'center', gap: 12, paddingTop: 8 },
  copy: { alignItems: 'center', gap: 12, paddingVertical: 12 },
  headline: { color: t.color.text, fontSize: t.type.display, lineHeight: t.type.display * 1.12, letterSpacing: -0.9, fontWeight: '800', textAlign: 'center' },
  lead: { color: t.color.muted, fontSize: t.type.body + 1, lineHeight: 24, textAlign: 'center', maxWidth: 340 },
  actions: { gap: 12, paddingTop: 8 },
  note: { color: t.color.muted, fontSize: t.type.caption, lineHeight: 18, textAlign: 'center', paddingTop: 8 },
}));
