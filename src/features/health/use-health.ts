import { useCallback, useEffect, useRef, useState } from 'react';

import type { HealthMeasurement } from '@/types/health-measurement';

import { deleteMeasurement, fetchHealth, fetchHistory, saveMeasurement } from './health-service';
import type { MeasurementDraft } from './measurement-validation';
import { tr } from '@/i18n';

type Snapshot = Awaited<ReturnType<typeof fetchHealth>>;

export function useHealth(userId: string) {
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const mounted = useRef(false);
  const generation = useRef(0);
  const locked = useRef(false);

  const load = useCallback(() => {
    if (locked.current) return;
    locked.current = true;
    const request = ++generation.current;
    return fetchHealth(userId).then((next) => {
      if (mounted.current && request === generation.current) setSnapshot(next);
    }).catch(() => {
      if (mounted.current && request === generation.current) {
        setSnapshot(null);
        setError(tr('Measurements could not be loaded. Check your connection and tap Refresh.'));
      }
    }).finally(() => {
      if (request === generation.current) {
        locked.current = false;
        if (mounted.current) setBusy(false);
      }
    });
  }, [userId]);
  useEffect(() => {
    mounted.current = true;
    void load();
    return () => { mounted.current = false; generation.current += 1; locked.current = false; };
  }, [load]);

  function refresh() {
    if (locked.current) return;
    setBusy(true);
    setError('');
    setNotice('');
    void load();
  }
  async function mutate(operation: () => Promise<void>, successMessage: string) {
    if (locked.current) return false;
    locked.current = true;
    const request = ++generation.current;
    setBusy(true);
    setError('');
    setNotice('');
    let confirmed = false;
    try {
      await operation();
      confirmed = true;
      if (!mounted.current || request !== generation.current) return true;
      // Never manufacture a successful row locally. All cards/history are refetched.
      setSnapshot(null);
      setNotice(successMessage);
      const next = await fetchHealth(userId);
      if (mounted.current && request === generation.current) setSnapshot(next);
    } catch {
      if (mounted.current && request === generation.current) {
        setError(confirmed
          ? tr('The change was saved, but refreshed measurements could not be loaded. Tap Refresh; do not submit it again.')
          : tr('The change could not be confirmed. Your input is kept. Check your connection and Refresh before retrying to avoid a duplicate if the server received it.'));
      }
    } finally {
      if (request === generation.current) {
        locked.current = false;
        if (mounted.current) setBusy(false);
      }
    }
    return confirmed;
  }

  async function loadMore() {
    if (locked.current || !snapshot?.hasMore || !snapshot.history.length) return;
    locked.current = true;
    const request = ++generation.current;
    setBusy(true);
    setError('');
    try {
      const page = await fetchHistory(userId, snapshot.history[snapshot.history.length - 1]);
      if (mounted.current && request === generation.current) {
        setSnapshot((previous) => previous && ({
          ...previous, hasMore: page.hasMore,
          history: [...previous.history, ...page.history.filter((row) => !previous.history.some((old) => old.id === row.id))],
        }));
      }
    } catch {
      if (mounted.current && request === generation.current) setError(tr('More history could not be loaded. Check your connection and retry Load more.'));
    } finally {
      if (request === generation.current) {
        locked.current = false;
        if (mounted.current) setBusy(false);
      }
    }
  }

  return {
    snapshot, busy, error, notice, refresh, loadMore,
    save: (draft: MeasurementDraft, original?: HealthMeasurement) =>
      mutate(() => saveMeasurement(userId, draft, original), original ? tr('Measurement updated.') : tr('Measurement saved.')),
    remove: (row: HealthMeasurement) => mutate(() => deleteMeasurement(userId, row), tr('Measurement deleted.')),
  };
}
