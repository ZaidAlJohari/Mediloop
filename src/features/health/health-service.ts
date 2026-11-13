import { createSnapshotCache } from './snapshot-cache';
import { getDataClient } from '@/lib/supabase';
import { HEALTH_METRICS, type HealthMeasurement, type HealthMetricType, type MeasurementHistoryCursor } from '@/types/health-measurement';

import { historyFilter, validateMeasurement, type MeasurementDraft } from './measurement-validation';

export const HISTORY_PAGE_SIZE = 20;
const TIMEOUT_MS = 20000;

async function withTimeout<T>(run: (signal: AbortSignal) => PromiseLike<T>): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try { return await run(controller.signal); }
  finally { clearTimeout(timer); }
}

async function userClient(expectedUserId: string) {
  const client = getDataClient();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const result = await Promise.race([
      client.auth.getUser(),
      new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error('Session check timed out')), TIMEOUT_MS); }),
    ]);
    if (result.error || !result.data.user || result.data.user.id !== expectedUserId) {
      throw new Error('Session could not be verified');
    }
    return { client, userId: result.data.user.id };
  } finally { clearTimeout(timer); }
}

async function readHealth(userId: string) {
  const { client } = await userClient(userId);
  // One bounded query per metric guarantees latest readings even when the first
  // history page contains many entries of a single type.
  const latest = await Promise.all((Object.keys(HEALTH_METRICS) as HealthMetricType[]).map(async (metric) => {
    const { data, error } = await withTimeout((signal) => client.from('health_measurements').select('*')
      .eq('user_id', userId).eq('metric_type', metric)
      .order('recorded_at', { ascending: false }).order('id', { ascending: false })
      .limit(1).abortSignal(signal).maybeSingle());
    if (error) throw error;
    return data;
  }));
  const page = await queryHistory(client, userId);
  return { latest: latest.filter((row): row is HealthMeasurement => row !== null), ...page };
}

async function queryHistory(client: ReturnType<typeof getDataClient>, userId: string, cursor?: MeasurementHistoryCursor) {
  let query = client.from('health_measurements').select('*').eq('user_id', userId)
    .order('recorded_at', { ascending: false }).order('id', { ascending: false })
    .limit(HISTORY_PAGE_SIZE + 1);
  if (cursor) query = query.or(historyFilter(cursor));
  const { data, error } = await withTimeout((signal) => query.abortSignal(signal));
  if (error) throw error;
  return { history: data.slice(0, HISTORY_PAGE_SIZE), hasMore: data.length > HISTORY_PAGE_SIZE };
}

export async function fetchHistory(userId: string, cursor: MeasurementHistoryCursor) {
  const { client } = await userClient(userId);
  return queryHistory(client, userId, cursor);
}

async function saveMeasurementRequest(userId: string, draft: MeasurementDraft, original?: HealthMeasurement) {
  const validation = validateMeasurement(draft, new Date(), original);
  if (!validation.valid) throw new Error('Invalid input');
  const { client } = await userClient(userId);
  // Explicit allowlist: no caller identity/source/server timestamp fields are spread.
  const values = validation.fields;
  if (original) {
    if (original.user_id !== userId || original.source !== 'manual' || original.metric_type !== draft.metric) {
      throw new Error('Measurement cannot be edited');
    }
    const { data, error } = await withTimeout((signal) => client.from('health_measurements').update(values)
      .eq('id', original.id).eq('user_id', userId).eq('source', 'manual')
      .select('id').abortSignal(signal).single());
    if (error || !data) throw error ?? new Error('Update was not confirmed');
  } else {
    const { data, error } = await withTimeout((signal) => client.from('health_measurements').insert({
      ...values, user_id: userId, source: 'manual',
      metric_type: draft.metric, unit: HEALTH_METRICS[draft.metric].unit,
    }).select('id').abortSignal(signal).single());
    if (error || !data) throw error ?? new Error('Insert was not confirmed');
  }
}

async function deleteMeasurementRequest(userId: string, row: HealthMeasurement) {
  if (row.user_id !== userId || row.source !== 'manual') throw new Error('Measurement cannot be deleted');
  const { client } = await userClient(userId);
  const { data, error } = await withTimeout((signal) => client.from('health_measurements').delete()
    .eq('id', row.id).eq('user_id', userId).eq('source', 'manual')
    .select('id').abortSignal(signal).single());
  if (error || !data) throw error ?? new Error('Delete was not confirmed');
}

const snapshotCache = createSnapshotCache<Awaited<ReturnType<typeof readHealth>>>();
export const SERIES_LIMIT = 500;
/**
 * Readings for one metric in a time range, oldest first, for charts. Bounded to the most recent
 * SERIES_LIMIT readings (truncated = true when older ones exist and are not shown).
 */
export async function fetchSeries(userId: string, metric: HealthMetricType, since: Date | null) {
  const { client } = await userClient(userId);
  let query = client.from('health_measurements').select('*').eq('user_id', userId).eq('metric_type', metric);
  if (since) query = query.gte('recorded_at', since.toISOString());
  const { data, error } = await withTimeout((signal) => query.order('recorded_at', { ascending: false }).order('id', { ascending: false })
    .limit(SERIES_LIMIT + 1).abortSignal(signal));
  if (error) throw new Error('Chart data could not load');
  const rows = (data ?? []) as HealthMeasurement[];
  return { rows: rows.slice(0, SERIES_LIMIT).reverse(), truncated: rows.length > SERIES_LIMIT };
}
/** Last 30 days of readings for Home sparklines (bounded). */
export async function fetchRecent(userId: string, days = 30) {
  const { client } = await userClient(userId);
  const { data, error } = await withTimeout((signal) => client.from('health_measurements').select('*').eq('user_id', userId)
    .gte('recorded_at', new Date(Date.now() - days * 86400000).toISOString()).order('recorded_at', { ascending: false }).limit(300).abortSignal(signal));
  if (error) throw new Error('Recent readings could not load');
  return (data ?? []) as HealthMeasurement[];
}
export function clearHealthSnapshot(userId?: string) { snapshotCache.clear(userId); }
export function fetchHealth(userId: string, preferCached = false) {
  return snapshotCache.read(userId, () => readHealth(userId), preferCached);
}
export async function saveMeasurement(userId: string, draft: MeasurementDraft, original?: HealthMeasurement) {
  snapshotCache.clear(userId);
  try { await saveMeasurementRequest(userId, draft, original); }
  finally { snapshotCache.clear(userId); }
}
export async function deleteMeasurement(userId: string, row: HealthMeasurement) {
  snapshotCache.clear(userId);
  try { await deleteMeasurementRequest(userId, row); }
  finally { snapshotCache.clear(userId); }
}
