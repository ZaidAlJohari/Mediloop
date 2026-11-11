import { useCallback, useEffect, useMemo, useSyncExternalStore } from 'react';
import { useFocusEffect } from 'expo-router';
import { AppState, Platform } from 'react-native';
import { createSnapshotService } from './nearby-data';
import { createNearbyController } from './nearby-state';
import { locateNearby } from './nearby-location';

export function useNearby() {
  const controller = useMemo(() => {
    const service = createSnapshotService();
    return createNearbyController({ locate: locateNearby, search: service.search, clear: service.clear });
  }, []);
  const state = useSyncExternalStore(controller.subscribe, controller.snapshot, controller.snapshot);
  useFocusEffect(useCallback(() => () => controller.clear(), [controller]));
  useEffect(() => {
    const sub = AppState.addEventListener('change', status => { if (status === 'background') controller.clear(); });
    // Browsers also clear on tab hide. External directions intentionally require a fresh search on return.
    const hidden = () => { if (document.hidden) controller.clear(); };
    if (Platform.OS === 'web' && typeof document !== 'undefined') document.addEventListener('visibilitychange', hidden);
    return () => {
      sub.remove(); controller.clear();
      if (Platform.OS === 'web' && typeof document !== 'undefined') document.removeEventListener('visibilitychange', hidden);
    };
  }, [controller]);
  return { controller, state };
}
