import { router, useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';
import { Text, View } from 'react-native';

import { ActionButton, AuthPage, Feedback, FormField } from './auth-ui';
import { useResendCooldown } from './resend-email';
import { useUI } from '@/design/primitives';
import { useAuth } from '@/features/auth/auth-provider';
import { emailRedirectTo } from '@/features/auth/auth-redirect';
import { authErrorMessage, validateEmail, validateNewPassword } from '@/features/auth/validation';
import { getSupabase } from '@/lib/supabase';
import { ltr, tr } from '@/i18n';

/** Never reveals whether an address is registered: the same notice follows every accepted request. */
export const RESET_SENT = 'If an account exists for {email}, we’ve sent a reset link. Check your spam folder too, and open the link on this device.';

export function ForgotPasswordForm() {
  const ui = useUI();
  const params = useLocalSearchParams<{ email?: string }>();
  const [email, setEmail] = useState(typeof params.email === 'string' ? params.email : '');
  const [busy, setBusy] = useState(false);
  const sending = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const { secondsLeft, markSent } = useResendCooldown(null);

  async function send() {
    if (sending.current || secondsLeft > 0) return;
    const invalid = validateEmail(email);
    setError(invalid);
    if (invalid) return;
    sending.current = true; setBusy(true);
    try {
      // The link comes back to /auth/callback, which recognises a reset link and opens /reset-password.
      const { error: authError } = await getSupabase().auth.resetPasswordForEmail(email.trim(), { redirectTo: emailRedirectTo() });
      if (authError) throw authError;
      markSent();
      setSentTo(email.trim());
    } catch (failure) {
      setError(authErrorMessage(failure, 'reset'));
    } finally { sending.current = false; setBusy(false); }
  }

  return <AuthPage>
    <Text accessibilityRole="header" style={ui.title}>{tr('Reset your password')}</Text>
    <Text style={ui.body}>{tr('Enter the email you signed up with. We’ll send a link to choose a new password.')}</Text>
    <FormField label={tr('Email')} value={email} onChangeText={setEmail} editable={!busy} autoCapitalize="none" autoCorrect={false}
      keyboardType="email-address" autoComplete="email" returnKeyType="send" onSubmitEditing={() => void send()} />
    {!!error && <Feedback message={error} error />}
    {!!sentTo && <Feedback message={tr(RESET_SENT, { email: ltr(sentTo) })} />}
    <ActionButton title={secondsLeft > 0 ? tr('Resend in {seconds} s', { seconds: secondsLeft }) : sentTo ? tr('Send again') : tr('Send reset link')}
      icon="mail" loading={busy} disabled={secondsLeft > 0} onPress={() => void send()} />
    <ActionButton title={tr('Back to login')} icon="log-in" secondary onPress={() => router.replace({ pathname: '/login', params: email.trim() ? { email: email.trim() } : {} })} />
  </AuthPage>;
}

/** After a reset link: the link signed this device in for a short time; choose the new password. */
export function ResetPasswordForm() {
  const ui = useUI();
  const { session } = useAuth();
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [busy, setBusy] = useState(false);
  const saving = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  async function save() {
    if (saving.current) return;
    const invalid = validateNewPassword(password, confirmation);
    setError(invalid);
    if (invalid) return;
    saving.current = true; setBusy(true);
    try {
      const { error: authError } = await getSupabase().auth.updateUser({ password });
      if (authError) throw authError;
      setPassword(''); setConfirmation(''); setSaved(true);
    } catch (failure) {
      setError(authErrorMessage(failure, 'update_password'));
    } finally { saving.current = false; setBusy(false); }
  }

  if (!session) return <AuthPage>
    <Text accessibilityRole="header" style={ui.title}>{tr('This reset link has expired')}</Text>
    <Text style={ui.body}>{tr('Ask for a new reset link and open it on this device.')}</Text>
    <ActionButton title={tr('Forgot password?')} icon="key" onPress={() => router.replace('/forgot-password')} />
    <ActionButton title={tr('Back to login')} icon="log-in" secondary onPress={() => router.replace('/login')} />
  </AuthPage>;
  if (saved) return <AuthPage>
    <Text accessibilityRole="header" style={ui.title}>{tr('Password updated')}</Text>
    <Text accessibilityLiveRegion="polite" style={ui.body}>{tr('Use your new password next time you log in.')}</Text>
    <ActionButton title={tr('Continue')} onPress={() => router.replace('/')} />
  </AuthPage>;
  return <AuthPage>
    <Text accessibilityRole="header" style={ui.title}>{tr('Set a new password')}</Text>
    {!!session.user.email && <Text style={ui.body}>{tr('For {email}', { email: ltr(session.user.email) })}</Text>}
    <FormField label={tr('New password')} value={password} onChangeText={setPassword} editable={!busy} autoCapitalize="none" autoCorrect={false}
      secureTextEntry autoComplete="new-password" returnKeyType="next" />
    <FormField label={tr('Confirm new password')} value={confirmation} onChangeText={setConfirmation} editable={!busy} autoCapitalize="none" autoCorrect={false}
      secureTextEntry autoComplete="new-password" returnKeyType="go" onSubmitEditing={() => void save()} />
    <View><Text style={ui.caption}>{tr('At least 8 characters.')}</Text></View>
    {!!error && <Feedback message={error} error />}
    <ActionButton title={tr('Save new password')} icon="check" loading={busy} onPress={() => void save()} />
  </AuthPage>;
}
