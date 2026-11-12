import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadTypeScript } from './load-typescript.mjs';
const read = p => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const m = await loadTypeScript(new URL('../src/design/date-picker-model.ts', import.meta.url));

test('Date values round-trip as YYYY-MM-DD and reject impossible dates', () => {
  assert.deepEqual(m.parseDateValue('2024-02-29'), { y: 2024, m: 1, d: 29 });
  assert.equal(m.parseDateValue('2023-02-29'), null);
  assert.equal(m.parseDateValue('2024-13-01'), null);
  assert.equal(m.parseDateValue(''), null); assert.equal(m.parseDateValue(null), null);
  assert.equal(m.formatDateValue({ y: 2026, m: 0, d: 5 }), '2026-01-05');
});
test('Changing month or year keeps the day valid and the year in range', () => {
  assert.deepEqual(m.clampDate({ y: 2026, m: 1, d: 31 }, 1900, 2030), { y: 2026, m: 1, d: 28 });
  assert.deepEqual(m.clampDate({ y: 2024, m: 1, d: 31 }, 1900, 2030), { y: 2024, m: 1, d: 29 });
  assert.equal(m.clampDate({ y: 1800, m: 0, d: 1 }, 1900, 2030).y, 1900);
  assert.equal(m.clampDate({ y: 2099, m: 0, d: 1 }, 1900, 2030).y, 2030);
});
test('Times round-trip as HH:MM, with optional :00 seconds for measurements', () => {
  assert.deepEqual(m.parseTimeValue('07:05'), { h: 7, mi: 5 });
  assert.deepEqual(m.parseTimeValue('23:59:59'), { h: 23, mi: 59 });
  assert.equal(m.parseTimeValue('24:00'), null); assert.equal(m.parseTimeValue('7:5'), null);
  assert.equal(m.formatTimeValue({ h: 7, mi: 5 }), '07:05');
  assert.equal(m.formatTimeValue({ h: 7, mi: 5 }, true), '07:05:00');
});
test('Wheel index stays inside the list', () => {
  assert.equal(m.wheelIndex(0, 44, 10), 0); assert.equal(m.wheelIndex(66, 44, 10), 2);
  assert.equal(m.wheelIndex(-50, 44, 10), 0); assert.equal(m.wheelIndex(9999, 44, 10), 9);
});
test('Every date and time input uses the wheel picker, not typed YYYY-MM-DD / HH:MM', () => {
  for (const f of ['src/components/profile/profile-setup.tsx', 'src/components/profile/profile-editor.tsx', 'src/features/appointments/appointments-screen.tsx',
    'src/features/appointments/prep-screen.tsx', 'src/features/vault/vault-screen.tsx', 'src/components/health/measurement-form.tsx']) {
    const s = read(f);
    assert.match(s, /<(Date|Time)Field /, f);
    assert.doesNotMatch(s, /label=\{tr\('[^']*(YYYY-MM-DD|HH:MM|HH:mm)/, f);
  }
});
