import { router } from 'expo-router';
import { Text, View } from 'react-native';
import { MediLoopMark } from '@/design/primitives';

import { ActionButton, AuthPage, styles } from '@/components/auth/auth-ui';

export default function WelcomeScreen() {
  return (
    <AuthPage>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}><MediLoopMark /><Text style={styles.brand}>MediLoop</Text></View>
      <Text style={styles.title}>Your health. Connected.</Text>
      <Text style={styles.subtitle}>Your personal health companion.</Text>
      <ActionButton title="Log In" onPress={() => router.push('/login')} />
      <ActionButton title="Create Account" secondary onPress={() => router.push('/register')} />
    </AuthPage>
  );
}
