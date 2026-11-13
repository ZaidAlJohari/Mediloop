import * as Linking from 'expo-linking';
import { Platform } from 'react-native';
import { redirectUrlFor } from './auth-links';

/**
 * Where the confirmation e-mail sends people back to. It must be in the Supabase Auth redirect allow-list:
 * https://mediloop.expo.app/auth/callback, mediloop://auth/callback, and for Expo Go exp://… /--/auth/callback.
 */
export function emailRedirectTo() {
  const origin = Platform.OS === 'web' && typeof window !== 'undefined' ? window.location.origin : undefined;
  return redirectUrlFor(Platform.OS, origin, path => Linking.createURL(path)) ?? undefined;
}
