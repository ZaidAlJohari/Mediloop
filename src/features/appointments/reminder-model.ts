// Appointment reminders: pure model (unit-tested). Local notifications on this phone only; no
// server, no push. Lock-screen text is generic by default; the provider name appears only if the
// user turns that on. Symptoms, notes, questions and documents are never put in a notification.
import { tr } from '@/i18n';

export type ReminderChoice = 'off' | '1d' | '2h' | 'custom';
export const REMINDER_CHOICES: readonly ReminderChoice[] = ['off', '1d', '2h', 'custom'];
export const CUSTOM_LIMITS = { minMinutes: 5, maxMinutes: 14 * 24 * 60 } as const;
export type ReminderSetting = { choice: ReminderChoice; customMinutes: number; prep: boolean; ids: string[] };
export type ReminderStore = { userId: string; showProvider: boolean; byAppointment: Record<string, ReminderSetting> };
export const REMINDER_STORAGE_KEY = 'mediloop.reminders.v1';
export const OFF: ReminderSetting = { choice: 'off', customMinutes: 60, prep: false, ids: [] };

export function minutesBefore(setting: Pick<ReminderSetting, 'choice' | 'customMinutes'>): number | null {
  if (setting.choice === '1d') return 24 * 60;
  if (setting.choice === '2h') return 120;
  if (setting.choice === 'custom') return Math.min(CUSTOM_LIMITS.maxMinutes, Math.max(CUSTOM_LIMITS.minMinutes, Math.round(setting.customMinutes)));
  return null;
}
/** When to fire; null if off or already in the past (never schedule something that fires now). */
export function triggerAt(startsAt: string, minutes: number | null, now = new Date()): Date | null {
  if (minutes === null) return null;
  const at = Date.parse(startsAt) - minutes * 60000;
  return Number.isFinite(at) && at > now.getTime() + 30000 ? new Date(at) : null;
}
/** The "prepare" nudge fires a day before (or never, if that has passed). */
export function prepTriggerAt(startsAt: string, now = new Date()) { return triggerAt(startsAt, 24 * 60 + 60, now); }

export type ReminderContent = { title: string; body: string; data: { url: string } };
export function reminderContent(a: { id: string; provider: string }, showProvider: boolean): ReminderContent {
  return { title: 'MediLoop', body: showProvider ? tr('Appointment reminder: {provider}', { provider: a.provider }) : tr('MediLoop: appointment reminder'),
    data: { url: '/appointments' } };
}
export function prepContent(a: { id: string; provider: string }, showProvider: boolean): ReminderContent {
  return { title: 'MediLoop', body: showProvider ? tr('Prepare for your visit with {provider}', { provider: a.provider }) : tr('Prepare for your visit'),
    data: { url: '/appointment-prep?id=' + a.id } };
}
/** Only internal routes can be opened from a notification. */
export function safeNotificationUrl(url: unknown): string | null {
  return typeof url === 'string' && /^\/(appointments|appointment-prep\?id=[0-9a-f-]{36})$/i.test(url) ? url : null;
}
export function parseStore(raw: string | null, userId: string): ReminderStore {
  try {
    const v = raw ? JSON.parse(raw) : null;
    if (v && v.userId === userId && typeof v.byAppointment === 'object' && v.byAppointment) {
      const byAppointment: Record<string, ReminderSetting> = {};
      for (const [id, s] of Object.entries(v.byAppointment as Record<string, Partial<ReminderSetting>>)) {
        if (!/^[0-9a-f-]{36}$/i.test(id) || !s || !REMINDER_CHOICES.includes(s.choice as ReminderChoice)) continue;
        byAppointment[id] = { choice: s.choice as ReminderChoice, customMinutes: Number(s.customMinutes) || 60, prep: s.prep === true,
          ids: Array.isArray(s.ids) ? s.ids.filter((x): x is string => typeof x === 'string') : [] };
      }
      return { userId, showProvider: v.showProvider === true, byAppointment };
    }
  } catch { /* corrupted: start clean */ }
  return { userId, showProvider: false, byAppointment: {} };
}
/** Appointments whose reminders must be cancelled (gone, no longer upcoming) or rescheduled. */
export function reconcilePlan(store: ReminderStore, rows: readonly { id: string; status: string; starts_at: string }[], now = new Date()) {
  const live = new Map(rows.map(r => [r.id, r]));
  const cancel: string[] = [], reschedule: string[] = [];
  for (const [id, s] of Object.entries(store.byAppointment)) {
    const a = live.get(id);
    if (!a || a.status !== 'upcoming' || Date.parse(a.starts_at) <= now.getTime()) cancel.push(id);
    else if (s.choice !== 'off' || s.prep) reschedule.push(id);
  }
  return { cancel, reschedule };
}
