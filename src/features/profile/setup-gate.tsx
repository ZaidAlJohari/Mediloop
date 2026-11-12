import AsyncStorage from '@react-native-async-storage/async-storage';
import { router, useSegments } from 'expo-router';
import { useEffect, useRef } from 'react';

import { useAuth } from '@/features/auth/auth-provider';
import { fetchProfile } from './profile-service';
import { parseSetupFlag, setupKey, shouldOfferSetup } from './setup-model';

// Offers the profile setup page once per account on this device, right after sign-up/log-in,
// while the basics (date of birth, height, weight) are missing. Never over a share link.
// Any failure (offline, storage blocked) simply skips the offer; the app keeps working.
export function SetupGate() {
  const { session } = useAuth();
  const segments = useSegments();
  const firstSegment = segments[0] as string | undefined;
  const checked = useRef<string | null>(null);
  const userId = session?.user.id;
  useEffect(() => {
    if (!userId || checked.current === userId) return;
    if (firstSegment !== undefined && firstSegment !== '(tabs)') return;
    checked.current = userId;
    let active = true;
    void (async () => {
      try {
        const flag = parseSetupFlag(await AsyncStorage.getItem(setupKey(userId)));
        if (flag) return;
        const profile = await fetchProfile();
        if (!active) return;
        if (shouldOfferSetup({ flag, profile, firstSegment })) router.push('/setup');
        else await AsyncStorage.setItem(setupKey(userId), 'done');
      } catch { /* skip the offer */ }
    })();
    return () => { active = false; };
  }, [userId, firstSegment]);
  return null;
}
