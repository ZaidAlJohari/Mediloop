// Pure language-preference logic (unit-tested).
import type { Language } from './core';
export type LanguagePreference = 'system' | Language;
export const LANGUAGE_PREFERENCES: readonly LanguagePreference[] = ['system', 'en', 'ar'];
export const LANGUAGE_STORAGE_KEY = 'mediloop.language-preference';
/** Anything unknown, missing or corrupted falls back to System. */
export function parseLanguagePreference(value: unknown): LanguagePreference {
  return value === 'en' || value === 'ar' ? value : 'system';
}
/** System follows the device's first preferred language: Arabic if it is Arabic, otherwise English. */
export function resolveLanguage(preference: LanguagePreference, deviceLanguages: readonly (string | null | undefined)[]): Language {
  if (preference !== 'system') return preference;
  return (deviceLanguages[0] ?? '').toLowerCase().startsWith('ar') ? 'ar' : 'en';
}
