// Web: reminders are not offered (no reliable local notifications in a browser tab).
import { OFF, parseStore, type ReminderSetting, type ReminderStore } from './reminder-model';
export const remindersSupported = false;
type Appt = { id: string; provider: string; starts_at: string; status: string };
export function initReminders() {}
export async function loadReminders(userId: string): Promise<ReminderStore> { return parseStore(null, userId); }
export async function permission(): Promise<'granted' | 'denied' | 'undetermined'> { return 'denied'; }
export async function requestPermission() { return false; }
export async function applyReminder(userId: string, _a: Appt, _s: ReminderSetting, _showProvider?: boolean) { return parseStore(null, userId); }
export async function reconcileReminders(_userId: string, _rows: readonly Appt[]) {}
export async function clearAllReminders() {}
export { OFF };
