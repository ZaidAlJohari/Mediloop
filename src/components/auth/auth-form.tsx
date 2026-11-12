import { Link } from 'expo-router';
import { useRef, useState } from 'react';
import { Text } from 'react-native';

import { ActionButton, AuthBrand, AuthPage, Feedback, FormField, useAuthStyles } from './auth-ui';

import { authErrorMessage, validateCredentials, type AuthMode } from '@/features/auth/validation';
import { getSupabase } from '@/lib/supabase';
import { tr } from '@/i18n';

export function AuthForm({ mode }: { mode: AuthMode }) {
  const styles = useAuthStyles();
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
      <AuthBrand />
      <Text style={styles.title}>{register ? tr('Create Account') : tr('Log In')}</Text>
      <Text style={styles.subtitle}>{register ? tr('Start with your email and a secure password.') : tr('Welcome back. Pick up where you left off.')}</Text>
      <FormField label={tr('Email')} value={email} onChangeText={setEmail} editable={!busy}
        autoCapitalize="none" autoCorrect={false} keyboardType="email-address" autoComplete="email" />
      <FormField label={tr('Password')} value={password} onChangeText={setPassword} editable={!busy}
        autoCapitalize="none" autoCorrect={false} secureTextEntry autoComplete={register ? 'new-password' : 'current-password'}
        returnKeyType={register ? 'next' : 'go'} onSubmitEditing={register ? undefined : submit} />
      {!!register && <FormField label={tr('Confirm Password')} value={confirmation} onChangeText={setConfirmation}
        editable={!busy} autoCapitalize="none" autoCorrect={false} secureTextEntry
        autoComplete="new-password" returnKeyType="go" onSubmitEditing={submit} />}
      {!!register && <Text style={styles.subtitle}>{tr('Use at least 8 characters. Your account may require email confirmation.')}</Text>}
      {!!error && <Feedback message={error} error />}
      {!!notice && <Feedback message={notice} />}
      <ActionButton title={register ? tr('Create Account') : tr('Log In')} loading={busy} onPress={submit} />
      {!busy && <>
        <Link href={register ? '/login' : '/register'} replace style={styles.link}>
          {register ? tr('Already registered? Log In') : tr('Create an account')}
        </Link>
        <Link href="/welcome" replace style={styles.link}>{tr('Back to welcome')}</Link>
      </>}
    </AuthPage>
  );
}
