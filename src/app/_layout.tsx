import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { OpeningIntro } from '@/design/intro';
import { NotificationRouter } from '@/features/appointments/notification-router';
import { MotionProvider, useMotion } from '@/design/motion';
import { ThemeProvider, useTheme } from '@/design/theme';
import { LanguageProvider } from '@/i18n/provider';

import { ActionButton, AuthPage, Feedback, SessionLoading } from '@/components/auth/auth-ui';
import { AuthProvider, useAuth } from '@/features/auth/auth-provider';
import { SetupGate } from '@/features/profile/setup-gate';
import { tr } from '@/i18n';

// Keep the native splash up until the opening animation has drawn its identical first frame.
SplashScreen.preventAutoHideAsync().catch(() => {});

function RootNavigator() {
  const auth = useAuth();
  const { reduced } = useMotion();
  const t = useTheme();
  if (auth.status === 'loading') return <SessionLoading />;
  if (auth.status === 'error') {
    return <AuthPage><Feedback message={auth.error} error /><ActionButton title={tr('Retry')} onPress={auth.retry} /></AuthPage>;
  }
  return (
    <Stack screenOptions={{ headerShown: false, animation: reduced ? 'none' : 'fade', animationDuration: 180, contentStyle: { backgroundColor: t.color.background } }}>
      <Stack.Protected guard={!!auth.session}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="setup" options={{ gestureEnabled: false }} />
        <Stack.Screen name="volunteer" />
        <Stack.Screen name="medical-vault" />
        <Stack.Screen name="appointments" />
        <Stack.Screen name="appointment-prep" />
        <Stack.Screen name="health-passport" />
        <Stack.Screen name="care-circle" />
        <Stack.Screen name="ai-chat" options={{ gestureEnabled: false }} />
      </Stack.Protected>
      <Stack.Protected guard={!auth.session}>
        <Stack.Screen name="welcome" />
        <Stack.Screen name="login" />
        <Stack.Screen name="register" />
      </Stack.Protected>
      {/* Public, read-only share links: available signed in or out. Keep it LAST: the first available
          screen is where "/" lands, so it must be (tabs) signed in and welcome signed out. */}
      <Stack.Screen name="p" />
    </Stack>
  );
}

export default function RootLayout() {
  return <ThemeProvider><MotionProvider><LanguageProvider><AuthProvider><RootNavigator /><SetupGate /><NotificationRouter /></AuthProvider><OpeningIntro /></LanguageProvider></MotionProvider></ThemeProvider>;
}
