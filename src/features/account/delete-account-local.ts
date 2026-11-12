// After the account is deleted: forget per-account choices kept on this device.
// Theme and language are device settings and stay. Reminders are cleared by signing out.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { setupKey } from '@/features/profile/setup-model';
import { VOICE_CONSENT_KEY } from '@/features/medi-ai/voice-model';

export async function clearLocalAccountData(userId: string) {
  await AsyncStorage.multiRemove([setupKey(userId), VOICE_CONSENT_KEY]).catch(() => {});
}
