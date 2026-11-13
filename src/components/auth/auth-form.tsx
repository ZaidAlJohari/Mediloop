import { Link } from 'expo-router';
import { useRef, useState } from 'react';
import { Text, View } from 'react-native';

import { ActionButton, AuthPage, Feedback, FormField, LegalLinks, useAuthStyles } from './auth-ui';
import { BrandMark } from '@/design/loop';
import { Entrance } from '@/design/motion';
import { makeStyles } from '@/design/theme';

import { authErrorMessage, validateCredentials, type AuthMode } from '@/features/auth/validation';
import { getSupabase } from '@/lib/supabase';
import { tr } from '@/i18n';

export function AuthForm({ mode }: { mode: AuthMode }) {
  const styles = useAuthStyles(), local = useLocalStyles();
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
          setNotice(tr('Check your inbox for a confirmation email. Confirm your address, then return to MediLoop to log in. If you already have an account, log in instead.'));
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
      <Entrance animate style={local.head}>
        <BrandMark width={72} />
        <Text accessibilityRole="header" style={[styles.title, local.center]}>{register ? tr('Create your account') : tr('Welcome back')}</Text>
      </Entrance>
      <FormField label={tr('Email')} value={email} onChangeText={setEmail} editable={!busy}
        autoCapitalize="none" autoCorrect={false} keyboardType="email-address" autoComplete="email" />
      <FormField label={tr('Password')} value={password} onChangeText={setPassword} editable={!busy}
        autoCapitalize="none" autoCorrect={false} secureTextEntry autoComplete={register ? 'new-password' : 'current-password'}
        returnKeyType={register ? 'next' : 'go'} onSubmitEditing={register ? undefined : submit} />
      {!!register && <FormField label={tr('Confirm Password')} value={confirmation} onChangeText={setConfirmation}
        editable={!busy} autoCapitalize="none" autoCorrect={false} secureTextEntry
        autoComplete="new-password" returnKeyType="go" onSubmitEditing={submit} />}
      {!!register && <Text style={local.hint}>{tr('At least 8 characters.')}</Text>}
      {!!error && <Feedback message={error} error />}
      {!!notice && <Feedback message={notice} />}
      <ActionButton title={register ? tr('Create Account') : tr('Log In')} loading={busy} onPress={submit} />
      {!!register && <LegalLinks prefix={tr('By creating an account you agree to the')} />}
      {!busy && <View style={local.links}>
        <Link href={register ? '/login' : '/register'} replace style={styles.link}>
          {register ? tr('Already registered? Log In') : tr('Create an account')}
        </Link>
        <Link href="/welcome" replace style={local.back}>{tr('Back')}</Link>
      </View>}
    </AuthPage>
  );
}

const useLocalStyles = makeStyles(t => ({
  head: { alignItems: 'center', gap: 14, paddingBottom: 6 },
  center: { textAlign: 'center' },
  hint: { color: t.color.muted, fontSize: t.type.caption, lineHeight: 18, marginTop: -8 },
  links: { alignItems: 'center', gap: 0, paddingTop: 4 },
  back: { minHeight: 44, color: t.color.muted, fontSize: 15, fontWeight: '600', paddingVertical: 10, textAlign: 'center' },
}));
