import { useState } from 'react';
import { Text, View } from 'react-native';

import { MotionPressable, useSuccessFeedback } from '@/design/motion';
import { Icon, SourceBadge } from '@/design/primitives';
import { useTheme } from '@/design/theme';
import { ActionButton, Feedback, FormField, useAuthStyles } from '@/components/auth/auth-ui';
import { inputHint, measurementToDraft, validateMeasurement, type MeasurementDraft, type MeasurementErrors } from '@/features/health/measurement-validation';
import { HEALTH_METRICS, metricLabel, type HealthMeasurement, type HealthMetricType } from '@/types/health-measurement';
import { tr } from '@/i18n';
import { DateField, TimeField } from '@/design/date-picker';

export function MeasurementForm({ original, initialMetric, busy, error, onSave, onCancel }: {
  original?: HealthMeasurement;
  initialMetric?: HealthMetricType;
  busy: boolean;
  error: string;
  onSave: (draft: MeasurementDraft, original?: HealthMeasurement) => Promise<boolean>;
  onCancel: () => void;
}) {
  const feedback = useSuccessFeedback();
  const t = useTheme(), styles = useAuthStyles();
  const [draft, setDraft] = useState(() => ({ ...measurementToDraft(original), metric: original?.metric_type ?? initialMetric ?? 'weight' }));
  const [errors, setErrors] = useState<MeasurementErrors>({});
  function edit(field: keyof MeasurementDraft, value: string) {
    setDraft((previous) => ({ ...previous, [field]: value }));
    setErrors({});
  }
  const metric = HEALTH_METRICS[draft.metric];
  async function submit() {
    const result = validateMeasurement(draft, new Date(), original);
    if (!result.valid) { setErrors(result.errors); return; }
    setErrors({});
    if (await onSave(draft, original)) { feedback(); onCancel(); }
  }

  return (
    <View style={{ gap: 16 }}>
      <Text style={styles.title}>{original ? tr('Edit Measurement') : tr('Add Measurement')}</Text>
      <SourceBadge source="manual" />
      {original ? <Text style={styles.label}>{metricLabel(draft.metric)}</Text> :
        <View accessibilityRole="radiogroup" style={{ gap: 8 }}>
          {(Object.keys(HEALTH_METRICS) as HealthMetricType[]).map((key) => (
            <MotionPressable key={key} accessibilityRole="radio" accessibilityLabel={metricLabel(key)}
              accessibilityState={{ checked: draft.metric === key, disabled: busy }} disabled={busy}
              onPress={() => { setDraft((previous) => ({ ...previous, metric: key, value: '', systolic: '', diastolic: '' })); setErrors({}); }}
              style={({ pressed }) => [styles.button, styles.secondary, { flexDirection: 'row', gap: 10 }, draft.metric === key && { borderColor: t.color.accent, borderWidth: 2 }, pressed && styles.dim]}>
              <Icon name={draft.metric === key ? 'check-circle' : 'circle'} size={18} /><Text style={[styles.label, { flexShrink: 1 }]}>{metricLabel(key)}</Text>
            </MotionPressable>
          ))}
        </View>}
      {draft.metric === 'blood_pressure' ? <>
        <FormField label={tr('Systolic (mmHg)')} value={draft.systolic} onChangeText={(value) => edit('systolic', value)}
          keyboardType="number-pad" editable={!busy} />
        <Text style={styles.subtitle}>{inputHint('systolic')}</Text>
        {!!errors.systolic && <Feedback error message={errors.systolic} />}
        <FormField label={tr('Diastolic (mmHg)')} value={draft.diastolic} onChangeText={(value) => edit('diastolic', value)}
          keyboardType="number-pad" editable={!busy} />
        <Text style={styles.subtitle}>{inputHint('diastolic')}</Text>
        {!!errors.diastolic && <Feedback error message={errors.diastolic} />}
      </> : <>
        <FormField label={tr('{metric} ({unit})', { metric: metricLabel(draft.metric), unit: metric.unit })} value={draft.value}
          onChangeText={(value) => edit('value', value)}
          keyboardType={draft.metric === 'resting_heart_rate' ? 'number-pad' : 'decimal-pad'} editable={!busy} />
        <Text style={styles.subtitle}>{inputHint(draft.metric)}</Text>
        {!!errors.value && <Feedback error message={errors.value} />}
      </>}
      <Text style={styles.subtitle}>{tr('Input limits only; these are not medical reference ranges.')}</Text>
      <DateField label={tr('Recorded date')} value={draft.date} onChange={(value) => edit('date', value ?? '')} disabled={busy}
        minYear={new Date().getFullYear() - 10} maxYear={new Date().getFullYear()} />
      {!!errors.date && <Feedback error message={errors.date} />}
      <TimeField label={tr('Recorded time')} value={draft.time} onChange={(value) => edit('time', value ?? '')} disabled={busy} seconds />
      <Text style={styles.subtitle}>{tr('Use your device’s local time. Future dates and times are not accepted.')}</Text>
      {!!errors.time && <Feedback error message={errors.time} />}
      {error ? <Feedback error message={error} /> : null}
      <ActionButton title={original ? tr('Save Changes') : tr('Save Measurement')} onPress={() => void submit()} loading={busy} />
      <ActionButton title={tr('Cancel')} secondary onPress={onCancel} disabled={busy} />
    </View>
  );
}
