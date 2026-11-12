// Opens the in-app screen a reminder points to (allowlisted routes only).
import { useEffect } from 'react';
import { router } from 'expo-router';
import * as Notifications from 'expo-notifications';
import { safeNotificationUrl } from './reminder-model';
import { initReminders } from './reminder-service';

export function NotificationRouter() {
  useEffect(() => {
    initReminders();
    let active = true;
    const open = (data: unknown) => {
      const url = safeNotificationUrl((data as { url?: unknown } | null)?.url);
      if (url) router.push(url as never);
    };
    Notifications.getLastNotificationResponseAsync().then(r => { if (active && r) open(r.notification.request.content.data); }).catch(() => {});
    const sub = Notifications.addNotificationResponseReceivedListener(r => open(r.notification.request.content.data));
    return () => { active = false; sub.remove(); };
  }, []);
  return null;
}
