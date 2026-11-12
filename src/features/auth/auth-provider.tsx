import type { Session } from '@supabase/supabase-js';
import { clearAllReminders } from '@/features/appointments/reminder-service';
import { createContext, useContext, useEffect, useState, type PropsWithChildren } from 'react';
import { AppState, Platform } from 'react-native';

import { authErrorMessage } from './validation';

import { getSupabase } from '@/lib/supabase';
import { tr } from '@/i18n';

type AuthState =
  | { status: 'loading'; session: null; error: null }
  | { status: 'ready'; session: Session | null; error: null }
  | { status: 'error'; session: null; error: string };

type AuthContextValue = AuthState & {
  retry: () => void;
  signOut: () => Promise<string | null>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: PropsWithChildren) {
  const [state, setState] = useState<AuthState>({ status: 'loading', session: null, error: null });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    let restoring = true;
    let timedOut = false;
    let signedOut = false;
    let unsubscribe = () => {};
    let stopRefresh = () => {};
    const timeout = setTimeout(() => {
      timedOut = true;
      if (active) setState({ status: 'error', session: null, error: tr('Checking your session took too long. Check your connection and retry.') });
    }, 20000);

    async function restore() {
      try {
        const supabase = getSupabase();
        const { data: listener } = supabase.auth.onAuthStateChange((event, session) => {
          if (!active || timedOut || event === 'INITIAL_SESSION') return;
          if (event === 'SIGNED_OUT') {
            signedOut = true;
            clearTimeout(timeout);
            setState({ status: 'ready', session: null, error: null });
          } else if (!restoring) {
            setState({ status: 'ready', session, error: null });
          }
        });
        unsubscribe = () => listener.subscription.unsubscribe();

        if (Platform.OS !== 'web') {
          const updateRefresh = (appState: string | null | undefined) => {
            if (appState === 'active') void supabase.auth.startAutoRefresh();
            else void supabase.auth.stopAutoRefresh();
          };
          updateRefresh(AppState.currentState);
          const subscription = AppState.addEventListener('change', updateRefresh);
          stopRefresh = () => {
            subscription.remove();
            void supabase.auth.stopAutoRefresh();
          };
        }

        const { data, error } = await supabase.auth.getSession();
        if (error) throw error;
        let session = data.session;
        if (session) {
          // Storage alone is not evidence that a session is still valid.
          const { data: verified, error: verificationError } = await supabase.auth.getUser();
          if (verificationError) {
            if (verificationError.status === 401 || verificationError.status === 403) {
              await clearAllReminders().catch(() => {});
              const { error: signOutError } = await supabase.auth.signOut({ scope: 'local' });
              if (signOutError) throw signOutError;
              session = null;
            } else {
              throw verificationError;
            }
          } else if (!verified.user) {
            throw new Error('Session verification failed');
          } else {
            session = { ...session, user: verified.user };
          }
        }
        if (active && !timedOut && !signedOut) setState({ status: 'ready', session, error: null });
      } catch (error) {
        if (active && !timedOut && !signedOut) {
          setState({ status: 'error', session: null, error: authErrorMessage(error, 'session') });
        }
      } finally {
        restoring = false;
        clearTimeout(timeout);
      }
    }

    void restore();
    return () => {
      active = false;
      clearTimeout(timeout);
      unsubscribe();
      stopRefresh();
    };
  }, [attempt]);

  function retry() {
    setState({ status: 'loading', session: null, error: null });
    setAttempt((value) => value + 1);
  }

  async function signOut() {
    try {
      // Reminders live on this phone only; never leave them behind for the next person.
      await clearAllReminders().catch(() => {});
      const { error } = await getSupabase().auth.signOut({ scope: 'local' });
      if (error) throw error;
      setState({ status: 'ready', session: null, error: null });
      return null;
    } catch (error) {
      return authErrorMessage(error, 'signout');
    }
  }

  return <AuthContext.Provider value={{ ...state, retry, signOut }}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used within AuthProvider');
  return context;
}
