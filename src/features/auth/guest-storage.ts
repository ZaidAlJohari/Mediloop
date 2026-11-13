import AsyncStorage from '@react-native-async-storage/async-storage';
import { safeReturnTo } from './auth-links';

// Stored on this device only. Storage failures never block the app: guest mode simply is not remembered.
const GUEST_KEY = 'mediloop.guest-mode.v1';
const RETURN_KEY = 'mediloop.return-to.v1';

export async function readGuestFlag() { try { return (await AsyncStorage.getItem(GUEST_KEY)) === '1'; } catch { return false; } }
export async function writeGuestFlag(on: boolean) {
  try { if (on) await AsyncStorage.setItem(GUEST_KEY, '1'); else await AsyncStorage.removeItem(GUEST_KEY); } catch { /* not remembered */ }
}
/** Remember where a guest was when they chose to create an account. */
export async function rememberReturnTo(path: string) {
  const safe = safeReturnTo(path);
  try { if (safe) await AsyncStorage.setItem(RETURN_KEY, safe); else await AsyncStorage.removeItem(RETURN_KEY); } catch { /* skip */ }
}
/** Read once and forget. */
export async function takeReturnTo() {
  try {
    const value = await AsyncStorage.getItem(RETURN_KEY);
    if (value !== null) await AsyncStorage.removeItem(RETURN_KEY);
    return safeReturnTo(value);
  } catch { return null; }
}
