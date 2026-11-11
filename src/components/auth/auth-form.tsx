import { Link } from 'expo-router';
import { useRef, useState } from 'react';
import { Text, View } from 'react-native';
import { MediLoopMark } from '@/design/primitives';

import { ActionButton, AuthPage, Feedback, FormField, styles } from './auth-ui';

import { authErrorMessage, validateCredentials, type AuthMode } from '@/features/auth/validation';
import { getSupabase } from '@/lib/supabase';

export function AuthForm({ mode }: { mode: AuthMode }) {
  const register = mode === 'register';
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [busy, setBusy] = useState(false);
  const submitting = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function submit() {
    if (submitting.current) return;
    setNotice(null);
    const validation = validateCredentials(mode, email, password, confirmation);
    setError(validation);
    if (validation) return;
    submitting.current = true;
    setBusy(true);
    try {
      const supabase = getSupabase();
      const credentials = { email: email.trim(), password };
      if (register) {
        const { data, error: authError } = await supabase.auth.signUp(credentials);
        if (authError) throw authError;
        if (!data.session) {
          setNotice('Check your inbox for a confirmation email. Confirm your address, then return to MediLoop to log in. If you already have an account, log in instead.');
          setPassword('');
          setConfirmation('');
        }
      } else {
        const { error: authError } = await supabase.auth.signInWithPassword(credentials);
        if (authError) throw authError;
      }
      // Auth state changes switch the protected route group automatically.
    } catch (failure) {
      setError(authErrorMessage(failure, mode));
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }

  return (
    <AuthPage>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}><MediLoopMark /><Text style={styles.brand}>MediLoop</Text></View>
      <Text style={styles.title}>{register ? 'Create Account' : 'Log In'}</Text>
      <Text style={styles.subtitle}>{register ? 'Start with your email and a secure password.' : 'Welcome back. Your health, connected.'}</Text>
      <FormField label="Email" value={email} onChangeText={setEmail} editable={!busy}
        autoCapitalize="none" autoCorrect={false} keyboardType="email-address" autoComplete="email" />
      <FormField label="Password" value={password} onChangeText={setPassword} editable={!busy}
        autoCapitalize="none" autoCorrect={false} secureTextEntry autoComplete={register ? 'new-password' : 'current-password'}
        returnKeyType={register ? 'next' : 'go'} onSubmitEditing={register ? undefined : submit} />
      {register && <FormField label="Confirm Password" value={confirmation} onChangeText={setConfirmation}
        editable={!busy} autoCapitalize="none" autoCorrect={false} secureTextEntry
        autoComplete="new-password" returnKeyType="go" onSubmitEditing={submit} />}
      {register && <Text style={styles.subtitle}>Use at least 8 characters. Your account may require email confirmation.</Text>}
      {error && <Feedback message={error} error />}
      {notice && <Feedback message={notice} />}
      <ActionButton title={register ? 'Create Account' : 'Log In'} loading={busy} onPress={submit} />
      {!busy && <>
        <Link href={register ? '/login' : '/register'} replace style={styles.link}>
          {register ? 'Already registered? Log In' : 'Create an account'}
        </Link>
        <Link href="/welcome" replace style={styles.link}>Back to welcome</Link>
      </>}
    </AuthPage>
  );
}
