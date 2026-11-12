// Pure theme-preference logic (unit-tested in tests/design-system.test.mjs).
export type ThemePreference = 'system' | 'light' | 'dark';
export const THEME_PREFERENCES: readonly ThemePreference[] = ['system', 'light', 'dark'];
export const THEME_STORAGE_KEY = 'mediloop.theme-preference';

/** Light is the default. Anything unknown, missing or corrupted falls back to Light;
 *  System and Dark are explicit choices in Profile → Appearance. */
export const DEFAULT_THEME_PREFERENCE: ThemePreference = 'light';
export function parsePreference(value: unknown): ThemePreference {
  return value === 'system' || value === 'light' || value === 'dark' ? value : DEFAULT_THEME_PREFERENCE;
}
export function resolveScheme(preference: ThemePreference, system: string | null | undefined): 'light' | 'dark' {
  if (preference !== 'system') return preference;
  return system === 'dark' ? 'dark' : 'light';
}
