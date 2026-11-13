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
import { AccountSheet } from '@/features/auth/guest-ui';
import { ReturnToGate } from '@/features/auth/return-to-gate';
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
      {/* expo-router 58 sends a guarded route to redirectTo (else the navigator's initial route or the first unguarded
          route in file order, which would be /p). State both destinations explicitly. */}
      {/* Signed in, or looking around as a guest (local flag; guests are blocked from saving anything). */}
      <Stack.Protected guard={!!auth.session || auth.guest} redirectTo="/welcome">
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
      <Stack.Protected guard={!auth.session} redirectTo="/">
        <Stack.Screen name="welcome" />
        <Stack.Screen name="login" />
        <Stack.Screen name="register" />
        <Stack.Screen name="forgot-password" />
      </Stack.Protected>
      {/* Public, read-only share links: available signed in or out, never a redirect target. */}
      <Stack.Screen name="p" />
      {/* E-mail confirmation links land here signed out, then continue into the app. */}
      <Stack.Screen name="auth/callback" options={{ gestureEnabled: false }} />
      {/* After a password-reset link (briefly signed in); shows its own "expired" state otherwise. */}
      <Stack.Screen name="reset-password" options={{ gestureEnabled: false }} />
    </Stack>
  );
}

export default function RootLayout() {
  return <ThemeProvider><MotionProvider><LanguageProvider><AuthProvider><RootNavigator /><SetupGate /><ReturnToGate /><NotificationRouter /><AccountSheet /></AuthProvider><OpeningIntro /></LanguageProvider></MotionProvider></ThemeProvider>;
}
