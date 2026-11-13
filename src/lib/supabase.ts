import 'react-native-url-polyfill/auto';

import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { Platform } from 'react-native';

import type { Database } from '@/types/database';
import { tr } from '@/i18n';
import { createGuestClient } from './guest-client';
import { isGuestMode, notifyAccountRequired } from './guest-mode';

let client: SupabaseClient<Database> | undefined;

export class SupabaseConfigurationError extends Error {
  constructor() {
    super(tr('Authentication is not configured. Please contact the app owner.'));
    this.name = 'SupabaseConfigurationError';
  }
}

// Lazy initialization keeps static web rendering independent of device storage.
export function getSupabase() {
  if (client) return client;
  const url = process.env.EXPO_PUBLIC_SUPABASE_URL?.trim();
  const key = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim();
  if (!url || !key || !key.startsWith('sb_publishable_')) {
    throw new SupabaseConfigurationError();
  }
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:' || parsed.username || parsed.password) {
      throw new SupabaseConfigurationError();
    }
  } catch {
    throw new SupabaseConfigurationError();
  }

  client = createClient<Database>(url, key, {
    auth: {
      ...(Platform.OS !== 'web' ? { storage: AsyncStorage } : {}),
      autoRefreshToken: true,
      persistSession: true,
      // PKCE: e-mail links carry a one-time ?code= that only this app/browser (which holds the code
      // verifier) can exchange, instead of putting tokens in the URL.
      flowType: 'pkce',
      // Kept false on purpose: src/app/auth/callback.tsx exchanges the code itself on web and native
      // alike. With true, supabase-js would also exchange it on page load (web only), racing the
      // callback page into a second exchange of a single-use code, and it would try to consume any
      // ?code= on unrelated pages.
      detectSessionInUrl: false,
    },
  });
  return client;
}

let guestClient: SupabaseClient<Database> | undefined;
/**
 * The client for health data, appointments, Medi AI, Passport, Vault and Care Circle. In guest mode it is a
 * local stand-in (src/lib/guest-client.ts): reads are empty, writes are refused, nothing is sent.
 * Sign-up, log-in, e-mail links and public share links always use getSupabase().
 */
export function getDataClient(): SupabaseClient<Database> {
  if (!isGuestMode()) return getSupabase();
  guestClient ??= createGuestClient(notifyAccountRequired) as unknown as SupabaseClient<Database>;
  return guestClient;
}
