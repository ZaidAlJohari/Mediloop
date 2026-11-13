import { useEffect, useRef, useState } from 'react';
import { Text, View } from 'react-native';

import { ActionButton, Feedback } from './auth-ui';
import { useUI } from '@/design/primitives';
import { emailRedirectTo } from '@/features/auth/auth-redirect';
import { resendSecondsLeft } from '@/features/auth/auth-links';
import { authErrorMessage } from '@/features/auth/validation';
import { getSupabase } from '@/lib/supabase';
import { ltr, tr } from '@/i18n';

/** Seconds left before another e-mail may be sent; ticks once a second while counting. */
export function useResendCooldown(initialSentAt: number | null) {
  const [sentAt, setSentAt] = useState(initialSentAt);
  const [now, setNow] = useState(() => Date.now());
  const left = resendSecondsLeft(sentAt, now);
  useEffect(() => {
    if (left <= 0) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [left]);
  return { secondsLeft: left, markSent: () => { const at = Date.now(); setSentAt(at); setNow(at); } };
}

/** "Resend email" with a 60-second cooldown (Supabase also rate-limits on the server). */
export function ResendEmail({ email, sentAt, label }: { email: string; sentAt: number | null; label: string }) {
  const { secondsLeft, markSent } = useResendCooldown(sentAt);
  const [busy, setBusy] = useState(false);
  const sending = useRef(false);
  const [result, setResult] = useState<{ message: string; error: boolean } | null>(null);
  async function resend() {
    if (sending.current || secondsLeft > 0) return;
    sending.current = true; setBusy(true); setResult(null);
    try {
      const { error } = await getSupabase().auth.resend({ type: 'signup', email: email.trim(), options: { emailRedirectTo: emailRedirectTo() } });
      if (error) throw error;
      markSent();
      setResult({ message: tr('Sent. It can take a few minutes to arrive.'), error: false });
    } catch (failure) {
      setResult({ message: authErrorMessage(failure, 'resend'), error: true });
    } finally { sending.current = false; setBusy(false); }
  }
  return <View style={{ gap: 10 }}>
    <ActionButton title={secondsLeft > 0 ? tr('Resend in {seconds} s', { seconds: secondsLeft }) : label} icon="mail" secondary
      loading={busy} disabled={secondsLeft > 0} onPress={() => void resend()} />
    {!!result && <Feedback message={result.message} error={result.error} />}
  </View>;
}

/** After sign-up when the address still has to be confirmed. */
export function CheckInbox({ email, sentAt, onBack }: { email: string; sentAt: number; onBack: () => void }) {
  const ui = useUI();
  return <View style={{ gap: 14 }}>
    <Text accessibilityRole="header" style={ui.heading}>{tr('Check your inbox')}</Text>
    <Text style={ui.body}>{tr('We sent a confirmation link to {email}. Open it on this device to finish creating your account.', { email: ltr(email.trim()) })}</Text>
    <Text style={ui.body}>{tr('Can’t find it? Check your spam or junk folder. If you already have an account, log in instead.')}</Text>
    <ResendEmail email={email} sentAt={sentAt} label={tr('Resend email')} />
    <ActionButton title={tr('Back to login')} icon="log-in" onPress={onBack} />
  </View>;
}
