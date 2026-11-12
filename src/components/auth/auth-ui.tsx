import { useState, type PropsWithChildren } from 'react';
import { Button, type IconName } from '@/design/primitives';
import { BrandMark, LoopLoader, Wordmark } from '@/design/loop';
import { makeStyles, useTheme } from '@/design/theme';
import {
  KeyboardAvoidingView, Platform, ScrollView,
  Text, TextInput, View, type TextInputProps,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { tr } from '@/i18n';
import { Linking } from 'react-native';

export const PRIVACY_URL = 'https://mediloop.expo.app/privacy.html';
export const TERMS_URL = 'https://mediloop.expo.app/terms.html';
/** Privacy Policy and Terms of Use, public pages on the MediLoop website. */
export function LegalLinks({ prefix }: { prefix?: string }) {
  const styles = useAuthStyles();
  const open = (url: string) => { void Linking.openURL(url).catch(() => {}); };
  return <Text style={styles.legal}>{prefix ? prefix + ' ' : ''}<Text accessibilityRole="link" style={styles.legalLink} onPress={() => open(TERMS_URL)}>{tr('Terms of Use')}</Text>{' · '}<Text accessibilityRole="link" style={styles.legalLink} onPress={() => open(PRIVACY_URL)}>{tr('Privacy Policy')}</Text></Text>;
}

export function AuthPage({ children }: PropsWithChildren) {
  const styles = useAuthStyles();
  return (
    <SafeAreaView style={styles.page}>
      <KeyboardAvoidingView style={styles.page} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.scroll}>
          <View style={styles.content}>{children}</View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

export function ActionButton({ title, onPress, loading = false, secondary = false, disabled = false, icon, destructive = false }: {
  title: string; onPress: () => void; loading?: boolean; secondary?: boolean; disabled?: boolean; icon?: IconName; destructive?: boolean;
}) {
  return <Button title={title} onPress={onPress} loading={loading} secondary={secondary} disabled={disabled} icon={icon} destructive={destructive} />;
}

export function FormField({ label, unit, ...props }: TextInputProps & { label: string; unit?: string }) {
  const [focused, setFocused] = useState(false);
  const t = useTheme(), styles = useAuthStyles();
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <View style={unit ? { flexDirection: 'row', alignItems: 'center', gap: 8 } : undefined}>
      <TextInput {...props} accessibilityLabel={unit ? label + ', ' + unit : label} placeholderTextColor={t.color.muted} onFocus={event => { setFocused(true); props.onFocus?.(event); }}
        onBlur={event => { setFocused(false); props.onBlur?.(event); }} style={[styles.input, focused && { borderColor: t.color.accent }, props.editable === false && styles.dim, unit ? { flex: 1, minWidth: 0 } : undefined, props.style]} />
      {!!unit && <Text style={styles.subtitle}>{unit}</Text>}
      </View>
    </View>
  );
}

export function Feedback({ message, error = false }: { message: string; error?: boolean }) {
  const styles = useAuthStyles();
  return <Text accessibilityRole={error ? 'alert' : undefined} accessibilityLiveRegion="polite"
    style={[styles.message, error && styles.error]}>{message}</Text>;
}

export function AuthBrand() {
  const styles = useAuthStyles();
  return <View style={styles.brandRow}><BrandMark width={48} /><Wordmark size={22} /></View>;
}

export function SessionLoading() {
  return <AuthPage><View style={{ alignItems: 'center', gap: 20 }}><BrandMark width={120} /><LoopLoader size={44} label={tr('Opening MediLoop')} /></View></AuthPage>;
}

export const useAuthStyles = makeStyles(t => ({
  page: { flex: 1, backgroundColor: t.color.background },
  scroll: { flexGrow: 1, justifyContent: 'center', padding: 24 },
  content: { width: '100%', maxWidth: 460, alignSelf: 'center', gap: 18 },
  brandRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  title: { color: t.color.text, fontSize: t.type.title, lineHeight: t.type.title * 1.15, letterSpacing: -0.7, fontWeight: '700' },
  display: { color: t.color.text, fontSize: t.type.display, lineHeight: t.type.display * 1.12, letterSpacing: -0.9, fontWeight: '800' },
  subtitle: { color: t.color.muted, fontSize: t.type.body, lineHeight: 23 },
  field: { gap: 8 },
  label: { color: t.color.text, fontSize: 15, fontWeight: '600' },
  input: { color: t.color.text, backgroundColor: t.color.surface, borderColor: t.color.border, borderWidth: 1, borderRadius: t.radius.sm, padding: 14, fontSize: 16, minHeight: 50 },
  button: { backgroundColor: t.color.accent, borderRadius: t.radius.sm, minHeight: 50, padding: 14, alignItems: 'center', justifyContent: 'center' },
  secondary: { backgroundColor: t.color.surface, borderWidth: 1, borderColor: t.color.border },
  buttonText: { color: t.color.onAccent, fontSize: 16, fontWeight: '700' },
  secondaryText: { color: t.color.text },
  dim: { opacity: 0.65 },
  message: { color: t.color.accent, fontSize: 15, lineHeight: 22 },
  error: { color: t.color.error },
  legal: { color: t.color.muted, fontSize: t.type.caption, lineHeight: 18, textAlign: 'center' },
  legalLink: { color: t.color.accent, fontWeight: '600' },
  link: { minHeight: 48, color: t.color.accent, fontSize: 16, fontWeight: '600', paddingVertical: 12, textAlign: 'center' },
}));
