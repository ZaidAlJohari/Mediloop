import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { loadTypeScript } from './load-typescript.mjs';
const read = p => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const r = await loadTypeScript(new URL('../src/features/appointments/reminder-model.ts', import.meta.url));
const ID = '11111111-2222-4333-8444-555555555555';
const now = new Date('2026-11-12T08:00:00Z');

test('Timing: off by default; 1 day / 2 hours / custom (clamped); never schedules in the past', () => {
  assert.equal(r.OFF.choice, 'off'); assert.equal(r.minutesBefore(r.OFF), null);
  assert.equal(r.minutesBefore({ choice: '1d', customMinutes: 0 }), 1440); assert.equal(r.minutesBefore({ choice: '2h', customMinutes: 0 }), 120);
  assert.equal(r.minutesBefore({ choice: 'custom', customMinutes: 1 }), 5); assert.equal(r.minutesBefore({ choice: 'custom', customMinutes: 1e9 }), 20160);
  assert.equal(r.triggerAt('2026-11-13T10:00:00Z', 1440, now).toISOString(), '2026-11-12T10:00:00.000Z');
  assert.equal(r.triggerAt('2026-11-12T09:00:00Z', 120, now), null, 'would fire in the past');
  assert.equal(r.triggerAt('garbage', 120, now), null);
});
test('Lock-screen privacy: generic by default, provider only when chosen, never notes/symptoms/documents', () => {
  const appt = { id: ID, provider: 'Dr Example', notes: 'private note', symptoms: ['Cough'] };
  const generic = r.reminderContent(appt, false), named = r.reminderContent(appt, true), prep = r.prepContent(appt, false);
  assert.equal(generic.body, 'MediLoop: appointment reminder'); assert.doesNotMatch(JSON.stringify(generic), /Dr Example|private note|Cough/);
  assert.match(named.body, /Dr Example/); assert.doesNotMatch(JSON.stringify(named), /private note|Cough/);
  assert.equal(prep.body, 'Prepare for your visit'); assert.equal(prep.data.url, '/appointment-prep?id=' + ID);
  assert.doesNotMatch(read('src/features/appointments/reminder-model.ts').replace(/\/\/.*$/gm, ''), /notes|symptom|questions|document/);
});
test('Notification taps open only allowlisted in-app routes', () => {
  assert.equal(r.safeNotificationUrl('/appointments'), '/appointments');
  assert.equal(r.safeNotificationUrl('/appointment-prep?id=' + ID), '/appointment-prep?id=' + ID);
  for (const bad of ['https://evil.example', '/vault', '/appointment-prep?id=x', 'javascript:alert(1)', null, 42]) assert.equal(r.safeNotificationUrl(bad), null);
});
test('Stored settings belong to one account; corrupted or foreign data is ignored', () => {
  const good = JSON.stringify({ userId: 'u1', showProvider: true, byAppointment: { [ID]: { choice: '2h', customMinutes: 60, prep: true, ids: ['n1'] }, nope: { choice: '2h' } } });
  const mine = r.parseStore(good, 'u1');
  assert.equal(mine.showProvider, true); assert.deepEqual(Object.keys(mine.byAppointment), [ID]);
  assert.deepEqual(r.parseStore(good, 'u2').byAppointment, {}, 'another account never sees these');
  assert.deepEqual(r.parseStore('{oops', 'u1').byAppointment, {});
});
test('Edits, deletes, cancellations and completed visits cancel or reschedule reminders', () => {
  const store = { userId: 'u1', showProvider: false, byAppointment: {
    a: { ...r.OFF, choice: '1d', ids: ['1'] }, b: { ...r.OFF, choice: '2h', ids: ['2'] }, c: { ...r.OFF, choice: '2h', ids: ['3'] }, d: { ...r.OFF, prep: true, ids: ['4'] } } };
  const plan = r.reconcilePlan(store, [
    { id: 'a', status: 'upcoming', starts_at: '2026-11-20T10:00:00Z' }, { id: 'b', status: 'cancelled', starts_at: '2026-11-20T10:00:00Z' },
    { id: 'd', status: 'upcoming', starts_at: '2026-11-01T10:00:00Z' }], now);
  assert.deepEqual(plan.cancel.sort(), ['b', 'c', 'd']); assert.deepEqual(plan.reschedule, ['a']);
});
test('Permission only after an explanation; local only; web hides it; sign-out clears everything', () => {
  const card = read('src/features/appointments/reminder-card.tsx'), svc = read('src/features/appointments/reminder-service.ts');
  assert.match(card, /if \(!explain\) \{ setExplain\(next\); return; \}\s*setExplain\(null\);\s*if \(!\(await requestPermission\(\)\)\)/);
  assert.match(card, /nothing is sent to a server/);
  assert.equal(execSync('grep -rn "getExpoPushTokenAsync\\|getDevicePushTokenAsync\\|registerForPush" src || true', { encoding: 'utf8' }), '', 'no push');
  assert.match(svc, /SchedulableTriggerInputTypes\.DATE/);
  assert.match(read('src/features/appointments/reminder-service.web.ts'), /export const remindersSupported = false;/);
  assert.match(card, /if \(!remindersSupported\) return/); assert.match(card, /not available on the web/);
  assert.equal((read('src/features/auth/auth-provider.tsx').match(/await clearAllReminders\(\)\.catch/g) ?? []).length, 2, 'both sign-out paths clear reminders');
  assert.match(svc, /cancelAllScheduledNotificationsAsync\(\)/); assert.match(svc, /removeItem\(REMINDER_STORAGE_KEY\)/);
  assert.match(read('src/features/appointments/appointments-screen.tsx'), /void reconcileReminders\(userId,data\)/);
  assert.match(read('src/app/_layout.tsx'), /<NotificationRouter \/>/);
});
