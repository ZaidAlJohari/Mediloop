import { useCallback, useEffect, useRef, useState } from 'react';
import { useFocusEffect } from 'expo-router';

import { clearHealthSnapshot, fetchHealth } from '@/features/health/health-service';
import { fetchProfile } from '@/features/profile/profile-service';
import type { Profile } from '@/types/database';

async function dashboardProfile() {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([fetchProfile(), new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error('Profile request timed out')), 20000);
    })]);
  } finally { clearTimeout(timer); }
}
type HealthSnapshot = Awaited<ReturnType<typeof fetchHealth>>;
export function useDashboard(userId: string) {
  const [health, setHealth] = useState<HealthSnapshot | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);
  const [healthError, setHealthError] = useState(false);
  const [profileError, setProfileError] = useState(false);
  const [now, setNow] = useState(() => new Date());
  const generation = useRef(0);
  const alive = useRef(false);
  const pending = useRef(false);

  const load = useCallback((preferCached: boolean) => {
    if (pending.current) return;
    pending.current = true;
    const request = ++generation.current;
    return Promise.allSettled([fetchHealth(userId, preferCached), dashboardProfile()]).then(([readings, person]) => {
      if (!alive.current || generation.current !== request) return;
      setHealth(readings.status === 'fulfilled' ? readings.value : null);
      setHealthError(readings.status === 'rejected');
      const validPerson = person.status === 'fulfilled' && (!person.value || person.value.id === userId);
      setProfile(validPerson && person.status === 'fulfilled' ? person.value : null);
      setProfileError(!validPerson);
      setNow(new Date());
      setLoading(false);
    }).finally(() => { if (generation.current === request) pending.current = false; });
  }, [userId]);

  useEffect(() => () => clearHealthSnapshot(userId), [userId]);
  useFocusEffect(useCallback(() => {
    alive.current = true;
    void load(true);
    // Keeps greeting/current date truthful across local midnight without network polling.
    const timer = setInterval(() => setNow(new Date()), 60000);
    return () => { clearInterval(timer); alive.current = false; generation.current += 1; pending.current = false; };
  }, [load]));

  function refresh() {
    if (pending.current) return;
    setLoading(true);
    void load(false);
  }
  return { health, profile, loading, healthError, profileError, refresh, now };
}
