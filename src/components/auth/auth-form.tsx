import { Link, router, useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';
import { Text, View } from 'react-native';

import { ActionButton, AuthPage, Feedback, FormField, LegalLinks, useAuthStyles } from './auth-ui';
import { BrandMark } from '@/design/loop';
import { Entrance } from '@/design/motion';
import { makeStyles } from '@/design/theme';

import { authErrorMessage, isExistingAccount, isUnconfirmedEmail, validateCredentials, type AuthMode } from '@/features/auth/validation';
import { emailRedirectTo } from '@/features/auth/auth-redirect';
import { CheckInbox, ResendEmail } from './resend-email';
import { getSupabase } from '@/lib/supabase';
import { tr } from '@/i18n';

export function AuthForm({ mode }: { mode: AuthMode }) {
  const styles = useAuthStyles(), local = useLocalStyles();
  const register = mode === 'register';
  // Log in from the already-registered notice (or Back from Forgot password) pre-fills the address.
  const params = useLocalSearchParams<{ email?: string }>();
  const [email, setEmail] = useState(typeof params.email === 'string' ? params.email : '');
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [busy, setBusy] = useState(false);
  const submitting = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const [inbox, setInbox] = useState<{ email: string; sentAt: number } | null>(null);
  const [unconfirmed, setUnconfirmed] = useState(false);
  const [existing, setExisting] = useState<string | null>(null);

  async function submit() {
    if (submitting.current) return;
    setUnconfirmed(false);
    setExisting(null);
    const validation = validateCredentials(mode, email, password, confirmation);
    setError(validation);
    if (validation) return;
    submitting.current = true;
    setBusy(true);
    try {
      const supabase = getSupabase();
      const credentials = { email: email.trim(), password };
      if (register) {
        // The link in the e-mail comes back to /auth/callback (web) or mediloop://auth/callback (app).
        const { data, error: authError } = await supabase.auth.signUp({ ...credentials, options: { emailRedirectTo: emailRedirectTo() } });
        if (authError) throw authError;
        if (isExistingAccount(data.user)) {
          // Already registered: Supabase sent no e-mail, so "Check your inbox" would be wrong.
          setExisting(credentials.email);
          setPassword('');
          setConfirmation('');
        } else if (!data.session) {
          setInbox({ email: credentials.email, sentAt: Date.now() });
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
      if (!register && isUnconfirmedEmail(failure)) setUnconfirmed(true);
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
      {existing ? <View style={local.existing}>
        <Feedback message={tr('This email already has an account. Log in instead, or reset your password if you forgot it.')} />
        <ActionButton title={tr('Log in')} icon="log-in" onPress={() => router.replace({ pathname: '/login', params: { email: existing } })} />
        <ActionButton title={tr('Forgot password?')} icon="key" secondary onPress={() => router.push({ pathname: '/forgot-password', params: { email: existing } })} />
      </View> : inbox ? <CheckInbox email={inbox.email} sentAt={inbox.sentAt} onBack={() => router.replace('/login')} /> : <>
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
      {!register && <Text accessibilityRole="link" style={local.forgot} onPress={() => router.push({ pathname: '/forgot-password', params: email.trim() ? { email: email.trim() } : {} })}>{tr('Forgot password?')}</Text>}
      {!!unconfirmed && <ResendEmail email={email} sentAt={null} label={tr('Resend confirmation email')} />}
      <ActionButton title={register ? tr('Create Account') : tr('Log In')} loading={busy} onPress={submit} />
      {!!register && <LegalLinks prefix={tr('By creating an account you agree to the')} />}
      </>}
      {!busy && !inbox && !existing && <View style={local.links}>
        <Link href={register ? '/login' : '/register'} replace style={styles.link}>
          {register ? tr('Already registered? Log In') : tr('Create an account')}
        </Link>
        {/* A guest came here from a screen in the app: Back returns there. */}
        <Text accessibilityRole="link" style={local.back} onPress={() => router.canGoBack() ? router.back() : router.replace('/welcome')}>{tr('Back')}</Text>
      </View>}
    </AuthPage>
  );
}

const useLocalStyles = makeStyles(t => ({
  head: { alignItems: 'center', gap: 14, paddingBottom: 6 },
  center: { textAlign: 'center' },
  existing: { gap: 12 },
  forgot: { minHeight: 44, alignSelf: 'flex-end', color: t.color.accent, fontSize: 15, fontWeight: '600', paddingVertical: 10, marginTop: -8 },
  hint: { color: t.color.muted, fontSize: t.type.caption, lineHeight: 18, marginTop: -8 },
  links: { alignItems: 'center', gap: 0, paddingTop: 4 },
  back: { minHeight: 44, color: t.color.muted, fontSize: 15, fontWeight: '600', paddingVertical: 10, textAlign: 'center' },
}));
