import type { HealthMeasurement, HealthMetricType } from '@/types/health-measurement';
import { ltr, tr } from '@/i18n';

export const INPUT_RULES = {
  weight: { min: 0, exclusiveMin: true, max: 1000, decimals: 4, unit: 'kg' },
  resting_heart_rate: { min: 1, exclusiveMin: false, max: 400, decimals: 0, unit: 'bpm' },
  systolic: { min: 1, exclusiveMin: false, max: 500, decimals: 0, unit: 'mmHg' },
  diastolic: { min: 1, exclusiveMin: false, max: 350, decimals: 0, unit: 'mmHg' },
  blood_oxygen: { min: 0, exclusiveMin: true, max: 100, decimals: 4, unit: '%' },
  body_temperature: { min: 10, exclusiveMin: false, max: 50, decimals: 4, unit: '°C' },
  blood_glucose: { min: 0, exclusiveMin: true, max: 3000, decimals: 4, unit: 'mg/dL' },
} as const;

export type MeasurementDraft = {
  metric: HealthMetricType;
  value: string;
  systolic: string;
  diastolic: string;
  date: string;
  time: string;
};
export type MeasurementErrors = Partial<Record<keyof MeasurementDraft, string>>;
export type ValidatedFields = {
  value: number | null; systolic: number | null; diastolic: number | null; recorded_at: string;
};
export type ValidationResult =
  | { valid: true; fields: ValidatedFields }
  | { valid: false; errors: MeasurementErrors };

export function localDateTime(instant: Date) {
  const pad = (value: number, size = 2) => String(value).padStart(size, '0');
  return {
    date: [pad(instant.getFullYear(), 4), pad(instant.getMonth() + 1), pad(instant.getDate())].join('-'),
    time: [pad(instant.getHours()), pad(instant.getMinutes()), pad(instant.getSeconds())].join(':') +
      (instant.getMilliseconds() ? '.' + pad(instant.getMilliseconds(), 3) : ''),
  };
}

export function measurementToDraft(row?: HealthMeasurement, now = new Date()): MeasurementDraft {
  return {
    metric: row?.metric_type ?? 'weight',
    value: row?.value == null ? '' : String(row.value),
    systolic: row?.systolic == null ? '' : String(row.systolic),
    diastolic: row?.diastolic == null ? '' : String(row.diastolic),
    ...localDateTime(row ? new Date(row.recorded_at) : now),
  };
}

export function inputHint(key: keyof typeof INPUT_RULES) {
  const rule = INPUT_RULES[key];
  const range = rule.exclusiveMin ? tr('Greater than {min} and at most {max} {unit}', { min: rule.min, max: rule.max, unit: rule.unit })
    : tr('{min} to {max} {unit}', { min: rule.min, max: rule.max, unit: rule.unit });
  return range + (rule.decimals ? tr('; up to 4 decimal places.') : tr('; whole numbers only.'));
}

export function validateMeasurement(
  draft: MeasurementDraft, now = new Date(), original?: HealthMeasurement,
): ValidationResult {
  const errors: MeasurementErrors = {};
  const validMetrics = ['weight', 'resting_heart_rate', 'blood_pressure', 'blood_oxygen', 'body_temperature', 'blood_glucose'];
  if (!validMetrics.includes(draft.metric)) return { valid: false, errors: { metric: tr('Choose a supported measurement.') } };
  function numeric(field: 'value' | 'systolic' | 'diastolic', ruleKey: keyof typeof INPUT_RULES) {
    const raw = draft[field].trim();
    const rule = INPUT_RULES[ruleKey];
    // Decimal comma is accepted for local numeric keyboards; no grouping/exponents.
    const syntax = rule.decimals ? /^\d+(?:[.,]\d{1,4})?$/ : /^\d+$/;
    const value = Number(raw.replace(',', '.'));
    if (!syntax.test(raw) || !Number.isFinite(value) ||
        (rule.exclusiveMin ? value <= rule.min : value < rule.min) || value > rule.max) {
      errors[field] = tr('Enter a value: {hint}', { hint: inputHint(ruleKey) });
      return null;
    }
    return value;
  }
  const fields: ValidatedFields = { value: null, systolic: null, diastolic: null, recorded_at: '' };
  if (draft.metric === 'blood_pressure') {
    fields.systolic = numeric('systolic', 'systolic');
    fields.diastolic = numeric('diastolic', 'diastolic');
  } else fields.value = numeric('value', draft.metric);

  const dateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(draft.date.trim());
  const timeMatch = /^(\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?$/.exec(draft.time.trim());
  if (!dateMatch) errors.date = tr('Enter a real date as YYYY-MM-DD.');
  if (!timeMatch) errors.time = tr('Enter local time as HH:mm or HH:mm:ss (24-hour clock).');
  if (dateMatch && timeMatch) {
    const [, y, mo, d] = dateMatch;
    const [, h, mi, s = '0', ms = '0'] = timeMatch;
    const instant = new Date(0);
    instant.setFullYear(Number(y), Number(mo) - 1, Number(d));
    instant.setHours(Number(h), Number(mi), Number(s), Number(ms.padEnd(3, '0')));
    if (Number(y) < 1 || instant.getFullYear() !== Number(y) ||
        instant.getMonth() !== Number(mo) - 1 || instant.getDate() !== Number(d)) {
      errors.date = tr('Enter a real calendar date.');
    }
    if (instant.getHours() !== Number(h) || instant.getMinutes() !== Number(mi) ||
        instant.getSeconds() !== Number(s)) {
      errors.time = tr('Enter a valid local time; this time may not exist when clocks change.');
    }
    // Preserve the exact original instant (including offset/microseconds) when editing
    // values without changing the displayed time, including a repeated DST hour.
    const old = original ? localDateTime(new Date(original.recorded_at)) : undefined;
    fields.recorded_at = old?.date === draft.date && old?.time === draft.time
      ? original!.recorded_at : Number.isFinite(instant.getTime()) ? instant.toISOString() : '';
    if (!errors.date && !errors.time && new Date(fields.recorded_at).getTime() > now.getTime()) {
      errors.time = tr('Choose a recorded date and time that is not in the future.');
    }
  }
  return Object.keys(errors).length ? { valid: false, errors } : { valid: true, fields };
}

export function measurementText(row: Pick<HealthMeasurement, 'metric_type' | 'value' | 'systolic' | 'diastolic' | 'unit'>) {
  return ltr((row.metric_type === 'blood_pressure' ? row.systolic + ' / ' + row.diastolic : String(row.value)) + ' ' + row.unit);
}

// Only database-returned cursors are used, but validate before interpolating PostgREST filters.
export function historyFilter(cursor: { recorded_at: string; id: string }) {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(cursor.id) ||
      !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/.test(cursor.recorded_at) ||
      !Number.isFinite(Date.parse(cursor.recorded_at))) throw new Error('Invalid history cursor');
  return 'recorded_at.lt.' + cursor.recorded_at + ',and(recorded_at.eq.' + cursor.recorded_at + ',id.lt.' + cursor.id + ')';
}
