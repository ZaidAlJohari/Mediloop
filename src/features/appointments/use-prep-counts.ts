import { useEffect, useMemo, useState } from 'react';
import { useAuth } from '@/features/auth/auth-provider';
import type { PrepCounts } from './prep-model';
import { prepService } from './prep-service';

/**
 * Preparation progress for a set of appointments, from saved records only.
 * undefined = loading or failed quietly; null = not available on this database yet.
 */
export function usePrepCounts(appointmentIds: readonly string[]): Record<string, PrepCounts> | null | undefined {
  const { session } = useAuth();
  const userId = session?.user.id;
  const key = useMemo(() => [...appointmentIds].sort().join(','), [appointmentIds]);
  const [state, setState] = useState<{ key: string; value: Record<string, PrepCounts> | null } | null>(null);
  useEffect(() => {
    if (!userId || !key) return;
    let active = true;
    prepService(userId).counts(key.split(',')).then(value => { if (active) setState({ key, value }); }).catch(() => {});
    return () => { active = false; };
  }, [userId, key]);
  return state && state.key === key ? state.value : undefined;
}
