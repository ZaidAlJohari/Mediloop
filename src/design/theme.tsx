// Theme resolved at render time. Preference is Light (default) / System / Dark, stored on this device only
// (AsyncStorage, never synced). System follows the OS appearance live. On native, an explicit
// choice is also applied through Appearance.setColorScheme so native chrome (tab bar, alerts,
// keyboard, date pickers) follows it too.
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type PropsWithChildren } from 'react';
import { Appearance, Platform, StyleSheet, useColorScheme, type ImageStyle, type TextStyle, type ViewStyle } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SystemUI from 'expo-system-ui';
import { StatusBar } from 'expo-status-bar';
import { themes, type ColorScheme, type Theme } from './tokens';
import { DEFAULT_THEME_PREFERENCE, parsePreference, resolveScheme, THEME_STORAGE_KEY, type ThemePreference } from './theme-model';
export { THEME_PREFERENCES, type ThemePreference } from './theme-model';

type ThemeContextValue = { theme: Theme; preference: ThemePreference; setPreference: (next: ThemePreference) => void };
const ThemeContext = createContext<ThemeContextValue>({ theme: themes.light, preference: DEFAULT_THEME_PREFERENCE, setPreference: () => {} });

function applyNativeAppearance(preference: ThemePreference) {
  if (Platform.OS === 'web' || typeof Appearance.setColorScheme !== 'function') return;
  try { Appearance.setColorScheme(preference === 'system' ? 'unspecified' : preference); } catch { /* older runtimes */ }
}

export function ThemeProvider({ children }: PropsWithChildren) {
  const [preference, setPreferenceState] = useState<ThemePreference>(DEFAULT_THEME_PREFERENCE);
  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const stored = parsePreference(await AsyncStorage.getItem(THEME_STORAGE_KEY));
        if (mounted) { setPreferenceState(stored); applyNativeAppearance(stored); }
      } catch { /* storage unavailable: stay on the Light default */ }
    })();
    return () => { mounted = false; };
  }, []);
  // With an explicit override applied natively, useColorScheme reports the override; with
  // 'unspecified' it reports the OS again, so System keeps following the device.
  const system = useColorScheme();
  const scheme = resolveScheme(preference, system);
  const theme = themes[scheme];
  const setPreference = useCallback((next: ThemePreference) => {
    setPreferenceState(next);
    applyNativeAppearance(next);
    AsyncStorage.setItem(THEME_STORAGE_KEY, next).catch(() => { /* keep the in-memory choice */ });
  }, []);
  useEffect(() => { SystemUI.setBackgroundColorAsync(theme.color.background).catch(() => {}); }, [theme]);
  const value = useMemo(() => ({ theme, preference, setPreference }), [theme, preference, setPreference]);
  return <ThemeContext.Provider value={value}>
    <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
    {children}
  </ThemeContext.Provider>;
}

export function useTheme(): Theme { return useContext(ThemeContext).theme; }
export function useThemePreference() {
  const { preference, setPreference, theme } = useContext(ThemeContext);
  return { preference, setPreference, scheme: theme.scheme };
}

/** Styles built from the active theme, created once per scheme and cached. */
/** React Native 0.88's strict types no longer export StyleSheet.NamedStyles; same shape, so literals stay narrow. */
type NamedStyles<T> = { [P in keyof T]: ViewStyle | TextStyle | ImageStyle };
export function makeStyles<T extends NamedStyles<T>>(factory: (t: Theme) => T) {
  const cache: Partial<Record<ColorScheme, T>> = {};
  return function useStyles(): T {
    const t = useTheme();
    return (cache[t.scheme] ??= StyleSheet.create(factory(t)));
  };
}
