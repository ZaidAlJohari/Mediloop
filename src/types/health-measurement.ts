import { tr } from '@/i18n';
// Contract for the health_measurements migration confirmed applied by the owner.
// Only manual source is enabled; integrations require an explicit future migration.
export const HEALTH_METRICS = {
  weight: { label: 'Weight', unit: 'kg', shape: 'scalar' },
  resting_heart_rate: { label: 'Resting Heart Rate', unit: 'bpm', shape: 'scalar' },
  blood_pressure: { label: 'Blood Pressure', unit: 'mmHg', shape: 'blood_pressure' },
  blood_oxygen: { label: 'Blood Oxygen', unit: '%', shape: 'scalar' },
  body_temperature: { label: 'Body Temperature', unit: '°C', shape: 'scalar' },
  blood_glucose: { label: 'Blood Glucose', unit: 'mg/dL', shape: 'scalar' },
} as const;

export type HealthMetricType = keyof typeof HEALTH_METRICS;
/** The metric's name in the current UI language. */
export function metricLabel(metric: HealthMetricType) { return tr(HEALTH_METRICS[metric].label); }
export type MeasurementSource = 'manual';

type ScalarMetricType = Exclude<HealthMetricType, 'blood_pressure'>;
type ScalarMeasurementValue = {
  [Metric in ScalarMetricType]: {
    metric_type: Metric;
    unit: (typeof HEALTH_METRICS)[Metric]['unit'];
    value: number;
    systolic: null;
    diastolic: null;
  };
}[ScalarMetricType];

export type MeasurementValue = ScalarMeasurementValue | {
  metric_type: 'blood_pressure';
  unit: 'mmHg';
  value: null;
  systolic: number;
  diastolic: number;
};

// Ownership will be derived by the service from the authenticated user, never a form.
export type ManualMeasurementInput = MeasurementValue & {
  source: 'manual';
  recorded_at: string;
};

export type HealthMeasurement = MeasurementValue & {
  id: string;
  user_id: string;
  source: MeasurementSource;
  recorded_at: string;
  created_at: string;
  updated_at: string;
};

// ISO timestamps plus UUID break ties for descending keyset pagination.
export type MeasurementHistoryCursor = Pick<HealthMeasurement, 'recorded_at' | 'id'>;
