import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { execSync } from 'node:child_process';
const read = p => readFileSync(new URL('../' + p, import.meta.url), 'utf8');

test('No filler badges, embellishments or random italics', () => {
  assert.doesNotMatch(read('src/features/appointments/appointments-screen.tsx'), /YOUR APPOINTMENT RECORD/);
  assert.doesNotMatch(read('src/features/vault/vault-screen.tsx'), /USER UPLOAD/);
  const home = read('src/components/home/home-dashboard.tsx');
  for (const gone of ["tr('AVAILABLE')", 'Your readings. Your timeline. Your MediLoop.', 'briefRule', 'MediLoop does not interpret them.']) assert.ok(!home.includes(gone), gone);
  assert.equal(execSync(`grep -rn "fontStyle: *'italic'" src || true`, { encoding: 'utf8' }).trim(), '');
});
test('Home has one clear primary action and specific section titles', () => {
  const home = read('src/components/home/home-dashboard.tsx');
  assert.match(home, /<Button title=\{tr\('Add a reading'\)\} icon="plus"/);
  assert.match(home, /tr\('Your latest readings'\)/);
});
test('Numbers that change use tabular figures so they do not jitter', () => {
  assert.match(read('src/components/home/home-dashboard.tsx'), /reading: \{[^}]*fontVariant: \['tabular-nums'\]/);
  assert.match(read('src/components/health/health-screen.tsx'), /value: \{[^}]*fontVariant: \['tabular-nums'\]/);
  assert.match(read('src/features/appointments/upcoming-appointments.tsx'), /date:\{[^}]*fontVariant:\['tabular-nums'\]/);
});
