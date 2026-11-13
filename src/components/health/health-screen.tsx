import { useCallback, useRef, useState } from 'react';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { KeyboardAvoidingView, Platform, ScrollView, Text, View, type ScrollViewInstance } from 'react-native';
import { LoopLoader } from '@/design/loop';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Chip, Icon, PageHeader, SectionHeader, SourceBadge } from '@/design/primitives';
import { TrendChart } from '@/components/health/trend-chart';
import { CHART_ICON, FEATURE_ICONS, METRIC_ICONS } from '@/design/ux-model';
import { makeStyles, useTheme } from '@/design/theme';
import { MotionPressable, useMotion, useSuccessFeedback } from '@/design/motion';
import { ActionButton, Feedback, useAuthStyles } from '@/components/auth/auth-ui';
import { MeasurementForm } from '@/components/health/measurement-form';
import { measurementText } from '@/features/health/measurement-validation';
import { useHealth } from '@/features/health/use-health';
import { HEALTH_METRICS, metricLabel, type HealthMeasurement, type HealthMetricType } from '@/types/health-measurement';
import { formatDateTime } from '@/lib/format-date';
import { tr } from '@/i18n';
import { requireAccount } from '@/lib/guest-mode';

function Reading({ row }: { row: HealthMeasurement }) {
  const styles = useStylesStyles(), common = useAuthStyles();
  return <>
    <Text style={styles.value}>{measurementText(row)}</Text>
    <Text style={common.subtitle}>{formatDateTime(row.recorded_at)}</Text>
    <SourceBadge source={row.source} />
  </>;
}

// Trends for each recorded measurement type, plus honest placeholders for not-yet-connected data.
function TrendsSection({ userId }: { userId: string }) {
  const t = useTheme(), styles = useStylesStyles(), common = useAuthStyles();
  const [metric, setMetric] = useState<HealthMetricType>('weight');
  return <>
    <SectionHeader title={tr('Trends')} icon={CHART_ICON} />
    <View accessibilityRole="radiogroup" accessibilityLabel={tr('Measurement to chart')} style={styles.chips}>
      {(Object.keys(HEALTH_METRICS) as HealthMetricType[]).map(m => <MotionPressable key={m} accessibilityRole="radio" accessibilityState={{ checked: metric === m }}
        onPress={() => setMetric(m)} style={[styles.chip, metric === m && { borderColor: t.metric[m].accent, backgroundColor: t.metric[m].surface }]}>
        <Icon name={METRIC_ICONS[m]} size={14} color={t.metric[m].accent} /><Text style={[styles.chipText, metric === m && { color: t.metric[m].accent }]}>{metricLabel(m)}</Text>
      </MotionPressable>)}
    </View>
    <View style={styles.card}><TrendChart key={metric} userId={userId} metric={metric} /></View>
    {([['Sleep', 'moon'], ['Activity', 'zap']] as const).map(([name, icon]) => <View key={name} style={[styles.card, styles.disabled]} accessibilityState={{ disabled: true }}>
      <View style={styles.metricTitle}><Icon name={icon} size={18} color={t.color.muted} /><Text style={[styles.heading, { flexShrink: 1 }]}>{tr(name)}</Text><Chip label={tr('COMING SOON')} /></View>
      <Text style={common.subtitle}>{tr('Connect Apple Health to see this. Not available yet; no data is shown.')}</Text>
    </View>)}
  </>;
}

export function HealthScreenContent({ userId }: { userId: string }) {
  const health = useHealth(userId);
  const t = useTheme(), styles = useStylesStyles(), common = useAuthStyles();
  const feedback = useSuccessFeedback();
  const { animate } = useMotion();
  const scroll = useRef<ScrollViewInstance>(null);
  const [form, setForm] = useState<{ original?: HealthMeasurement; metric?: HealthMetricType } | null>(null);
  const [deleting, setDeleting] = useState<HealthMeasurement | null>(null);
  const params = useLocalSearchParams<{ add?: string; metric?: string }>();
  const consumed = useRef<string | undefined>(undefined);
  useFocusEffect(useCallback(() => {
    if (typeof params.add !== 'string' || consumed.current === params.add) return;
    consumed.current = params.add;
    if (!requireAccount()) { router.setParams({ add: undefined, metric: undefined }); return; }
    const metric = typeof params.metric === 'string' && Object.hasOwn(HEALTH_METRICS, params.metric)
      ? params.metric as HealthMetricType : 'weight';
    setDeleting(null);
    setForm({ metric });
    scroll.current?.scrollTo({ y: 0, animated: false });
    router.setParams({ add: undefined, metric: undefined });
  }, [params.add, params.metric]));
  function openForm(original?: HealthMeasurement) {
    if (!requireAccount()) return;
    setDeleting(null);
    setForm({ original });
    scroll.current?.scrollTo({ y: 0, animated: animate });
  }
  return (
    <SafeAreaView style={common.page} edges={['top', 'left', 'right']}>
      <KeyboardAvoidingView style={common.page} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView ref={scroll} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.scroll}>
          <View style={styles.content}>
            <PageHeader title={tr('Health')} subtitle={tr('Your measurements and history')} icon={FEATURE_ICONS.health} />
            {health.notice ? <Feedback message={health.notice} /> : null}
            {health.error ? <Feedback error message={health.error} /> : null}
            <ActionButton title={tr('Refresh')} icon="refresh-cw" secondary onPress={() => void health.refresh()} disabled={health.busy} />
            {form ? <MeasurementForm key={form.original?.id ?? 'new-' + (form.metric ?? 'weight')} original={form.original} initialMetric={form.metric}
              busy={health.busy} error={health.error} onSave={health.save} onCancel={() => setForm(null)} /> : <>
              <ActionButton title={tr('Add Reading')} icon="plus" onPress={() => openForm()} disabled={health.busy || !health.snapshot} />
              <SectionHeader title={tr('Latest Measurements')} icon="activity" />
              {!!health.busy && <View style={styles.loading}><LoopLoader size={36} /><Text style={common.subtitle}>{tr('Loading measurements…')}</Text></View>}
              {!!health.snapshot && <>
                {(Object.keys(HEALTH_METRICS) as HealthMetricType[]).map((metric) => {
                  const row = health.snapshot?.latest.find((entry) => entry.metric_type === metric);
                  return <View key={metric} style={[styles.card, { borderStartColor: t.metric[metric].accent, borderStartWidth: 3 }]}>
                    <View style={styles.metricTitle}><Icon name={METRIC_ICONS[metric]} color={t.metric[metric].accent} size={20} /><Text style={[styles.heading, { flexShrink: 1 }]}>{metricLabel(metric)}</Text></View>
                    {row ? <Reading row={row} /> : <>
                      <Text style={common.subtitle}>{tr('No reading yet')}</Text><Text style={common.subtitle}>{tr('Add a manual reading to start your timeline.')}</Text>
                    </>}
                  </View>;
                })}
                <TrendsSection userId={userId} />
                <SectionHeader title={tr('Measurement History')} icon="clock" />
                {!health.snapshot.history.length && <Text style={common.subtitle}>{tr('No measurements yet. Add your first measurement above.')}</Text>}
                {health.snapshot.history.map((row) => (
                  <View key={row.id} style={styles.card}>
                    <View style={styles.metricTitle}><Icon name={METRIC_ICONS[row.metric_type]} color={t.metric[row.metric_type].accent} size={18} /><Text style={[styles.heading, { flexShrink: 1 }]}>{metricLabel(row.metric_type)}</Text></View>
                    <Reading row={row} />
                    {row.source === 'manual' && (deleting?.id === row.id ? <>
                      <Feedback message={tr('Delete this measurement permanently?')} />
                      <ActionButton title={tr('Confirm Delete')} icon="trash-2" destructive onPress={() => void health.remove(row).then((confirmed) => { if (confirmed) { setDeleting(null); feedback(); } })}
                        disabled={health.busy} />
                      <ActionButton title={tr('Keep Measurement')} secondary onPress={() => setDeleting(null)} disabled={health.busy} />
                    </> : <View style={styles.actions}>
                      <View style={styles.action}><ActionButton title={tr('Edit')} icon="edit-3" secondary onPress={() => openForm(row)} disabled={health.busy} /></View>
                      <View style={styles.action}><ActionButton title={tr('Delete')} icon="trash-2" secondary onPress={() => setDeleting(row)} disabled={health.busy} /></View>
                    </View>)}
                  </View>
                ))}
                {!!health.snapshot.hasMore && <ActionButton title={tr('Load more')} secondary onPress={() => void health.loadMore()} disabled={health.busy} />}
              </>}
            </>}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const useStylesStyles = makeStyles(t => ({
  scroll: { padding: t.space.xl, paddingBottom: t.space.section },
  content: { width: '100%', maxWidth: 640, alignSelf: 'center', gap: 18 },
  metricTitle: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  heading: { color: t.color.text, fontSize: 20, fontWeight: '600' },
  value: { color: t.color.text, fontSize: 26, fontWeight: '700', letterSpacing: -0.5, fontVariant: ['tabular-nums'] },
  card: { backgroundColor: t.color.surface, borderColor: t.color.border, borderWidth: 1, borderRadius: t.radius.card, padding: 18, gap: 12 },
  actions: { flexDirection: 'row', gap: 12 },
  action: { flex: 1 },
  loading: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { minHeight: 36, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, borderRadius: t.radius.pill, borderWidth: 1, borderColor: t.color.border, backgroundColor: t.color.surface },
  chipText: { color: t.color.text, fontSize: 13, fontWeight: '600' },
  disabled: { opacity: 0.8 },
}));
