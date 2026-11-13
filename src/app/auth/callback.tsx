// E-mail confirmation link target: https://mediloop.expo.app/auth/callback (web) or
// mediloop://auth/callback (app). Exchanges the one-time PKCE code (or a token hash) for a session,
// then continues into the app: profile setup for a new account (SetupGate), or the screen a guest
// was on. Password-reset links continue to /reset-password. Expired, used or foreign links get a
// plain explanation and a way back to log in.
import { router, useLocalSearchParams } from 'expo-router';
import * as Linking from 'expo-linking';
import { useEffect, useRef, useState } from 'react';
import { Platform, Text } from 'react-native';

import { ActionButton, AuthPage } from '@/components/auth/auth-ui';
import { LoopLoader } from '@/design/loop';
import { useUI } from '@/design/primitives';
import { useAuth } from '@/features/auth/auth-provider';
import { callbackProblem, readCallback, urlParams, type CallbackAction, type CallbackProblem } from '@/features/auth/auth-links';
import { takeReturnTo } from '@/features/auth/guest-storage';
import { getSupabase } from '@/lib/supabase';
import { tr } from '@/i18n';

export const CALLBACK_MESSAGES = {
  expired: { title: 'This link has expired', body: 'Links in our emails work for a limited time. Log in to get a new confirmation email, or use “Forgot password?” for a new reset link.' },
  invalid: { title: 'This link is not valid', body: 'It may have been used already or copied incompletely. If you have already confirmed your email, just log in.' },
  other_device: { title: 'Open the link on the same device', body: 'This link was opened in a different browser or app from the one you signed up in. Your email may already be confirmed: log in with your email and password.' },
  offline: { title: 'No connection', body: 'Unable to connect. Check your internet connection and try again.' },
  server: { title: 'Please try again shortly', body: 'The sign-in service is having trouble. Please try again in a few minutes.' },
} as const satisfies Record<CallbackProblem, { title: string; body: string }>;

/** Exchanges the link; `recovery` is true for a password-reset link (then the new-password screen follows). */
async function complete(action: CallbackAction): Promise<{ error: unknown; recovery: boolean }> {
  const auth = getSupabase().auth;
  if (action.kind === 'code') {
    const { data, error } = await auth.exchangeCodeForSession(action.code, action.flowId ? { flowId: action.flowId } : undefined);
    // redirectType is returned at runtime (auth-js 2.117) but missing from its published types.
    return { error, recovery: (data as { redirectType?: string | null } | null)?.redirectType === 'recovery' };
  }
  if (action.kind === 'token_hash') return { error: (await auth.verifyOtp({ token_hash: action.tokenHash, type: action.type })).error, recovery: action.type === 'recovery' };
  if (action.kind === 'tokens') return { error: (await auth.setSession({ access_token: action.accessToken, refresh_token: action.refreshToken })).error, recovery: action.recovery };
  return { error: null, recovery: false };
}

export default function AuthCallback() {
  const ui = useUI();
  const { session } = useAuth();
  const params = useLocalSearchParams();
  const linkingUrl = Linking.useLinkingURL();
  // Read the link once: the code inside is single-use.
  const [action] = useState(() => readCallback({ ...params, ...urlParams(Platform.OS === 'web' && typeof window !== 'undefined' ? window.location.href : linkingUrl) }));
  const [problem, setProblem] = useState<CallbackProblem | null>(() =>
    action.kind === 'error' ? action.reason : action.kind === 'missing' && !session ? 'invalid' : null);
  // Nothing to exchange while already signed in: just continue into the app.
  const [done, setDone] = useState<false | 'app' | 'reset'>(() => action.kind === 'missing' && !!session ? 'app' : false);
  const [attempt, setAttempt] = useState(0);
  const started = useRef(-1);
  const mounted = useRef(true);
  useEffect(() => () => { mounted.current = false; }, []);

  useEffect(() => {
    if (action.kind === 'error' || action.kind === 'missing' || started.current === attempt) return;
    started.current = attempt;   // exchange once per attempt (Try again after a network failure)
    // Not cancelled by re-renders (the session arriving mid-exchange); only ignored after unmount.
    void complete(action).then(({ error, recovery }) => {
      if (!mounted.current) return;
      if (error) setProblem(callbackProblem(error)); else setDone(recovery ? 'reset' : 'app');
    }, failure => { if (mounted.current) setProblem(callbackProblem(failure)); });
  }, [action, attempt]);

  // Navigate only once AuthProvider has the session, or the protected screens would bounce to /welcome.
  useEffect(() => {
    if (!done || !session) return;
    if (done === 'reset') { router.replace('/reset-password'); return; }
    let active = true;
    void takeReturnTo().then(to => { if (active) router.replace((to ?? '/') as never); });
    return () => { active = false; };
  }, [done, session]);

  if (problem) {
    const message = CALLBACK_MESSAGES[problem];
    return <AuthPage>
      <Text accessibilityRole="header" style={ui.title}>{tr(message.title)}</Text>
      <Text accessibilityRole="alert" style={ui.body}>{tr(message.body)}</Text>
      {(problem === 'offline' || problem === 'server') && <ActionButton title={tr('Try again')} onPress={() => { setProblem(null); setAttempt(value => value + 1); }} />}
      <ActionButton title={tr('Back to login')} icon="log-in" secondary={problem === 'offline' || problem === 'server'} onPress={() => router.replace('/login')} />
    </AuthPage>;
  }
  return <AuthPage>
    <LoopLoader size={44} label={tr('Confirming your email…')} />
  </AuthPage>;
}
