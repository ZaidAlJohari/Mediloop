// Language at render time: System / English / العربية, stored on this device only (AsyncStorage).
// RTL: our own layout flips immediately via a root `direction` style (Yoga on iOS/Android, CSS on
// web, where <html dir/lang> is also set). Native navigation chrome (tab bar, back gestures)
// follows I18nManager, which only changes after the app restarts; the Profile setting says so.
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type PropsWithChildren } from 'react';
import { I18nManager, Platform, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useLocales } from 'expo-localization';
import { setLanguage, type Language } from './core';
import { LANGUAGE_STORAGE_KEY, parseLanguagePreference, resolveLanguage, type LanguagePreference } from './language-model';

type LanguageContextValue = { language: Language; preference: LanguagePreference; setPreference: (next: LanguagePreference) => void; restartNeeded: boolean };
const LanguageContext = createContext<LanguageContextValue>({ language: 'en', preference: 'system', setPreference: () => {}, restartNeeded: false });

export function LanguageProvider({ children }: PropsWithChildren) {
  const [preference, setPreferenceState] = useState<LanguagePreference>('system');
  const locales = useLocales();
  useEffect(() => {
    let mounted = true;
    (async () => {
      try { const stored = parsePreference(await AsyncStorage.getItem(LANGUAGE_STORAGE_KEY)); if (mounted) setPreferenceState(stored); }
      catch { /* storage unavailable: stay on System */ }
    })();
    return () => { mounted = false; };
  }, []);
  const language = resolveLanguage(preference, locales.map(l => l.languageCode));
  // Set before children render so every tr() in this render uses the right language.
  setLanguage(language);
  const rtl = language === 'ar';
  // I18nManager.isRTL keeps its launch value until the app restarts, so this stays true until then.
  const restartNeeded = Platform.OS !== 'web' && I18nManager.isRTL !== rtl;
  useEffect(() => {
    if (Platform.OS === 'web') {
      if (typeof document !== 'undefined') { document.documentElement.lang = language; document.documentElement.dir = rtl ? 'rtl' : 'ltr'; }
      return;
    }
    try {
      I18nManager.allowRTL(true);
      if (I18nManager.isRTL !== rtl) I18nManager.forceRTL(rtl);
    } catch { /* older runtimes: our own layout still flips via the root direction style */ }
  }, [language, rtl]);
  const setPreference = useCallback((next: LanguagePreference) => {
    setPreferenceState(next);
    AsyncStorage.setItem(LANGUAGE_STORAGE_KEY, next).catch(() => { /* keep the in-memory choice */ });
  }, []);
  const value = useMemo(() => ({ language, preference, setPreference, restartNeeded }), [language, preference, setPreference, restartNeeded]);
  // Remount the tree on a language change so every string re-renders in the new language.
  return <LanguageContext.Provider value={value}>
    <View key={language} style={{ flex: 1, direction: rtl ? 'rtl' : 'ltr' }}>{children}</View>
  </LanguageContext.Provider>;
}
const parsePreference = parseLanguagePreference;
export function useLanguage() { return useContext(LanguageContext); }
