import assert from 'node:assert/strict';
import test from 'node:test';
import { loadTypeScript } from './load-typescript.mjs';

const { validateMeasurement, measurementToDraft, localDateTime, measurementText, historyFilter, INPUT_RULES } =
  await loadTypeScript(new URL('../src/features/health/measurement-validation.ts', import.meta.url));
// Pure validation fixtures only: no client, account, network, or database writes.
const now = new Date(2026, 9, 2, 12, 0, 0);
const draft = (metric, value = '') => ({
  metric, value, systolic: '', diastolic: '', date: '2026-10-01', time: '10:30',
});
const valid = (input) => validateMeasurement(input, now).valid;

test('new drafts contain no invented reading and use the real supplied clock', () => {
  const fresh = measurementToDraft(undefined, now);
  assert.equal(fresh.value, '');
  assert.equal(fresh.systolic, '');
  assert.equal(fresh.diastolic, '');
  assert.deepEqual({ date: fresh.date, time: fresh.time }, localDateTime(now));
  assert.equal(valid(fresh), false);
});

test('each scalar metric accepts its boundaries and rejects overflow', () => {
  for (const metric of ['weight', 'resting_heart_rate', 'blood_oxygen', 'body_temperature', 'blood_glucose']) {
    const rule = INPUT_RULES[metric];
    assert.equal(valid(draft(metric, String(rule.exclusiveMin ? 0.0001 : rule.min))), true, metric);
    assert.equal(valid(draft(metric, String(rule.max))), true, metric);
    assert.equal(valid(draft(metric, String(rule.max + 1))), false, metric);
    assert.equal(valid(draft(metric, String(rule.exclusiveMin ? 0 : rule.min - 1))), false, metric);
  }
});

test('blood pressure requires two bounded integers, not a scalar or diagnostic relationship', () => {
  const bp = { ...draft('blood_pressure', 'ignored'), systolic: '1', diastolic: '350' };
  assert.equal(valid(bp), true);
  assert.equal(valid({ ...bp, systolic: '500', diastolic: '1' }), true);
  for (const [field, values] of Object.entries({ systolic: ['', '0', '501', '1.5'], diastolic: ['', '0', '351', '1.5'] })) {
    for (const value of values) assert.equal(valid({ ...bp, [field]: value }), false);
  }
  const result = validateMeasurement(bp, now);
  assert.equal(result.fields.value, null);
});

test('decimal precision is preserved without clamping; heart rate is integer', () => {
  for (const metric of ['weight', 'blood_oxygen', 'body_temperature', 'blood_glucose']) {
    const result = validateMeasurement(draft(metric, '10,1234'), now);
    assert.equal(result.valid, true);
    assert.equal(result.fields.value, 10.1234);
    assert.equal(valid(draft(metric, '10.12345')), false);
  }
  assert.equal(valid(draft('resting_heart_rate', '10.5')), false);
});

test('empty, nonfinite, exponent, signed, grouped and garbage input is rejected', () => {
  for (const value of ['', ' ', 'NaN', 'Infinity', '1e2', '-1', '+1', '1,234.5', '2x']) {
    assert.equal(valid(draft('weight', value)), false, value);
  }
  assert.equal(valid(draft('unsupported', '1')), false);
});

test('date/time validation rejects calendar rollover and future dates with no UI skew allowance', () => {
  const base = draft('weight', '1');
  for (const date of ['2026-02-29', '2026-04-31', '0000-01-01', '2026-13-01', 'invalid']) {
    assert.equal(valid({ ...base, date }), false, date);
  }
  assert.equal(valid({ ...base, date: '2024-02-29' }), true);
  for (const time of ['24:00', '12:60', '12:00:60', 'abc']) assert.equal(valid({ ...base, time }), false);
  assert.equal(valid({ ...base, date: '2026-10-02', time: '12:00:00' }), true);
  assert.equal(valid({ ...base, date: '2026-10-02', time: '12:00:01' }), false);
});

test('local time converts to an ISO instant and identity fields never enter the validated payload', () => {
  const result = validateMeasurement({ ...draft('weight', '1'), user_id: 'not-accepted', source: 'whoop', id: 'not-accepted' }, now);
  assert.equal(result.valid, true);
  assert.equal(result.fields.recorded_at, new Date(2026, 9, 1, 10, 30).toISOString());
  assert.deepEqual(Object.keys(result.fields).sort(), ['diastolic', 'recorded_at', 'systolic', 'value']);
});

test('editing values preserves the exact unchanged recorded instant', () => {
  const original = { metric_type: 'weight', value: 1, systolic: null, diastolic: null,
    unit: 'kg', recorded_at: '2026-10-01T08:00:00.123456+00:00' };
  const result = validateMeasurement({ ...measurementToDraft(original), value: '2' }, now, original);
  assert.equal(result.valid, true);
  assert.equal(result.fields.recorded_at, original.recorded_at);
});

test('blood pressure formats both components and units', () => {
  assert.equal(measurementText({ metric_type: 'blood_pressure', systolic: 1, diastolic: 2, value: null, unit: 'mmHg' }), '1 / 2 mmHg');
  assert.equal(measurementText({ metric_type: 'weight', value: 1.25, unit: 'kg' }), '1.25 kg');
});

test('history cursor preserves microseconds, breaks time ties by id, and rejects filter injection', () => {
  const cursor = { id: '00000000-0000-0000-0000-000000000001', recorded_at: '2026-10-01T08:00:00.123456+00:00' };
  const filter = historyFilter(cursor);
  assert.ok(filter.includes('recorded_at.lt.' + cursor.recorded_at));
  assert.ok(filter.includes('id.lt.' + cursor.id));
  assert.throws(() => historyFilter({ ...cursor, id: cursor.id + ',user_id.neq.x' }));
  assert.throws(() => historyFilter({ ...cursor, recorded_at: 'bad),id.gt.x' }));
});
