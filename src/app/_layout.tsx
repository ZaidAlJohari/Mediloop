import { Stack } from 'expo-router';
import { MotionProvider, useMotion } from '@/design/motion';

import { ActionButton, AuthPage, Feedback, SessionLoading } from '@/components/auth/auth-ui';
import { AuthProvider, useAuth } from '@/features/auth/auth-provider';

function RootNavigator() {
  const auth = useAuth();
  const { reduced } = useMotion();
  if (auth.status === 'loading') return <SessionLoading />;
  if (auth.status === 'error') {
    return <AuthPage><Feedback message={auth.error} error /><ActionButton title="Retry" onPress={auth.retry} /></AuthPage>;
  }
  return (
    <Stack screenOptions={{ headerShown: false, animation: reduced ? 'none' : 'fade', animationDuration: 180 }}>
      <Stack.Protected guard={!!auth.session}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="volunteer" />
        <Stack.Screen name="medical-vault" />
        <Stack.Screen name="appointments" />
        <Stack.Screen name="ai-chat" options={{ gestureEnabled: false }} />
      </Stack.Protected>
      <Stack.Protected guard={!auth.session}>
        <Stack.Screen name="welcome" />
        <Stack.Screen name="login" />
        <Stack.Screen name="register" />
      </Stack.Protected>
    </Stack>
  );
}

export default function RootLayout() {
  return <MotionProvider><AuthProvider><RootNavigator /></AuthProvider></MotionProvider>;
}
