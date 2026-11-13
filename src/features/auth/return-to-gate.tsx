import { router, useSegments } from 'expo-router';
import { useEffect, useRef } from 'react';
import { useAuth } from './auth-provider';
import { takeReturnTo } from './guest-storage';

// A guest who chose "Create account" on some screen goes back to that screen once signed in (log-in
// path). The e-mail confirmation page does the same itself, so it is skipped here.
export function ReturnToGate() {
  const { session } = useAuth();
  const segments = useSegments();
  const onCallback = segments[0] === 'auth';
  const previous = useRef<string | null>(null);
  const userId = session?.user.id ?? null;
  useEffect(() => {
    const signedInNow = !!userId && previous.current !== userId;
    previous.current = userId;
    if (!signedInNow || onCallback) return;
    let active = true;
    void takeReturnTo().then(to => { if (active && to) router.replace(to as never); });
    return () => { active = false; };
  }, [userId, onCallback]);
  return null;
}
