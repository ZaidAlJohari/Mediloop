// Local appointment reminders on this phone (expo-notifications). No server, no push token.
import * as Notifications from 'expo-notifications';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { minutesBefore, OFF, parseStore, prepContent, prepTriggerAt, reconcilePlan, reminderContent, REMINDER_STORAGE_KEY, triggerAt,
  type ReminderSetting, type ReminderStore } from './reminder-model';

export const remindersSupported = true;
type Appt = { id: string; provider: string; starts_at: string; status: string };

let handlerSet = false;
export function initReminders() {
  if (handlerSet) return;
  handlerSet = true;
  Notifications.setNotificationHandler({ handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: false }) });
}
export async function loadReminders(userId: string): Promise<ReminderStore> {
  try { return parseStore(await AsyncStorage.getItem(REMINDER_STORAGE_KEY), userId); } catch { return parseStore(null, userId); }
}
async function save(store: ReminderStore) {
  try { await AsyncStorage.setItem(REMINDER_STORAGE_KEY, JSON.stringify(store)); } catch { /* reminders still fire; settings may not persist */ }
}
export async function permission(): Promise<'granted' | 'denied' | 'undetermined'> {
  try { const p = await Notifications.getPermissionsAsync(); return p.granted ? 'granted' : p.canAskAgain ? 'undetermined' : 'denied'; } catch { return 'denied'; }
}
export async function requestPermission() {
  try { return (await Notifications.requestPermissionsAsync({ ios: { allowAlert: true, allowSound: false, allowBadge: false } })).granted; } catch { return false; }
}
async function cancelIds(ids: readonly string[]) {
  await Promise.all(ids.map(id => Notifications.cancelScheduledNotificationAsync(id).catch(() => {})));
}
async function schedule(a: Appt, setting: ReminderSetting, showProvider: boolean): Promise<string[]> {
  const ids: string[] = [];
  const when = triggerAt(a.starts_at, minutesBefore(setting));
  if (when) ids.push(await Notifications.scheduleNotificationAsync({ content: reminderContent(a, showProvider),
    trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: when } }));
  const prepWhen = setting.prep ? prepTriggerAt(a.starts_at) : null;
  if (prepWhen) ids.push(await Notifications.scheduleNotificationAsync({ content: prepContent(a, showProvider),
    trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: prepWhen } }));
  return ids;
}
/** Replace this appointment's reminders with the given setting. Returns the saved store. */
export async function applyReminder(userId: string, a: Appt, setting: ReminderSetting, showProvider?: boolean) {
  const store = await loadReminders(userId);
  if (showProvider !== undefined) store.showProvider = showProvider;
  await cancelIds(store.byAppointment[a.id]?.ids ?? []);
  const active = a.status === 'upcoming' && (setting.choice !== 'off' || setting.prep);
  if (active) store.byAppointment[a.id] = { ...setting, ids: await schedule(a, setting, store.showProvider) };
  else delete store.byAppointment[a.id];
  await save(store);
  return store;
}
/** After appointments load or change: cancel for deleted/cancelled/completed/past, reschedule edits. */
export async function reconcileReminders(userId: string, rows: readonly Appt[]) {
  const store = await loadReminders(userId);
  const plan = reconcilePlan(store, rows);
  if (!plan.cancel.length && !plan.reschedule.length) return;
  for (const id of plan.cancel) { await cancelIds(store.byAppointment[id].ids); delete store.byAppointment[id]; }
  for (const id of plan.reschedule) {
    const a = rows.find(r => r.id === id)!, s = store.byAppointment[id];
    await cancelIds(s.ids);
    store.byAppointment[id] = { ...s, ids: await schedule(a, s, store.showProvider) };
  }
  await save(store);
}
/** Sign-out: remove every MediLoop reminder and its settings from this phone. */
export async function clearAllReminders() {
  try { await Notifications.cancelAllScheduledNotificationsAsync(); } catch { /* nothing scheduled */ }
  try { await AsyncStorage.removeItem(REMINDER_STORAGE_KEY); } catch { /* storage unavailable */ }
}
export { OFF };
