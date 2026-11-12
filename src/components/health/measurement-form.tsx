import { useState } from 'react';
import { Text, View } from 'react-native';

import { MotionPressable, useSuccessFeedback } from '@/design/motion';
import { Icon, SourceBadge } from '@/design/primitives';
import { useTheme } from '@/design/theme';
import { ActionButton, Feedback, FormField, useAuthStyles } from '@/components/auth/auth-ui';
import { inputHint, measurementToDraft, validateMeasurement, type MeasurementDraft, type MeasurementErrors } from '@/features/health/measurement-validation';
import { HEALTH_METRICS, type HealthMeasurement, type HealthMetricType } from '@/types/health-measurement';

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
      <Text style={styles.title}>{original ? 'Edit Measurement' : 'Add Measurement'}</Text>
      <SourceBadge source="manual" />
      {original ? <Text style={styles.label}>{metric.label}</Text> :
        <View accessibilityRole="radiogroup" style={{ gap: 8 }}>
          {(Object.keys(HEALTH_METRICS) as HealthMetricType[]).map((key) => (
            <MotionPressable key={key} accessibilityRole="radio" accessibilityLabel={HEALTH_METRICS[key].label}
              accessibilityState={{ checked: draft.metric === key, disabled: busy }} disabled={busy}
              onPress={() => { setDraft((previous) => ({ ...previous, metric: key, value: '', systolic: '', diastolic: '' })); setErrors({}); }}
              style={({ pressed }) => [styles.button, styles.secondary, { flexDirection: 'row', gap: 10 }, draft.metric === key && { borderColor: t.color.accent, borderWidth: 2 }, pressed && styles.dim]}>
              <Icon name={draft.metric === key ? 'check-circle' : 'circle'} size={18} /><Text style={[styles.label, { flexShrink: 1 }]}>{HEALTH_METRICS[key].label}</Text>
            </MotionPressable>
          ))}
        </View>}
      {draft.metric === 'blood_pressure' ? <>
        <FormField label="Systolic (mmHg)" value={draft.systolic} onChangeText={(value) => edit('systolic', value)}
          keyboardType="number-pad" editable={!busy} />
        <Text style={styles.subtitle}>{inputHint('systolic')}</Text>
        {!!errors.systolic && <Feedback error message={errors.systolic} />}
        <FormField label="Diastolic (mmHg)" value={draft.diastolic} onChangeText={(value) => edit('diastolic', value)}
          keyboardType="number-pad" editable={!busy} />
        <Text style={styles.subtitle}>{inputHint('diastolic')}</Text>
        {!!errors.diastolic && <Feedback error message={errors.diastolic} />}
      </> : <>
        <FormField label={metric.label + ' (' + metric.unit + ')'} value={draft.value}
          onChangeText={(value) => edit('value', value)}
          keyboardType={draft.metric === 'resting_heart_rate' ? 'number-pad' : 'decimal-pad'} editable={!busy} />
        <Text style={styles.subtitle}>{inputHint(draft.metric)}</Text>
        {!!errors.value && <Feedback error message={errors.value} />}
      </>}
      <Text style={styles.subtitle}>Input limits only; these are not medical reference ranges.</Text>
      <FormField label="Recorded date (YYYY-MM-DD)" value={draft.date}
        onChangeText={(value) => edit('date', value)} autoCapitalize="none" autoCorrect={false} editable={!busy} />
      {!!errors.date && <Feedback error message={errors.date} />}
      <FormField label="Recorded time (24-hour HH:mm:ss)" value={draft.time}
        onChangeText={(value) => edit('time', value)} autoCapitalize="none" autoCorrect={false} editable={!busy} />
      <Text style={styles.subtitle}>Use your device’s local time. Future dates and times are not accepted.</Text>
      {!!errors.time && <Feedback error message={errors.time} />}
      {error ? <Feedback error message={error} /> : null}
      <ActionButton title={original ? 'Save Changes' : 'Save Measurement'} onPress={() => void submit()} loading={busy} />
      <ActionButton title="Cancel" secondary onPress={onCancel} disabled={busy} />
    </View>
  );
}
