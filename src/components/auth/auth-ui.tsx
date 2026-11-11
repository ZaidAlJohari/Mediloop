import { useState, type PropsWithChildren } from 'react';
import { Button, MediLoopMark, type IconName } from '@/design/primitives';
import { theme as t } from '@/design/tokens';
import {
  ActivityIndicator, KeyboardAvoidingView, Platform, ScrollView,
  StyleSheet, Text, TextInput, View, type TextInputProps,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

export function AuthPage({ children }: PropsWithChildren) {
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
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <View style={unit ? { flexDirection: 'row', alignItems: 'center', gap: 8 } : undefined}>
      <TextInput {...props} accessibilityLabel={unit ? label + ', ' + unit : label} placeholderTextColor={t.color.muted} onFocus={event => { setFocused(true); props.onFocus?.(event); }}
        onBlur={event => { setFocused(false); props.onBlur?.(event); }} style={[styles.input, focused && { borderColor: t.color.accent }, props.editable === false && styles.dim, unit ? { flex: 1, minWidth: 0 } : undefined, props.style]} />
      {unit && <Text style={styles.subtitle}>{unit}</Text>}
      </View>
    </View>
  );
}

export function Feedback({ message, error = false }: { message: string; error?: boolean }) {
  return <Text accessibilityRole={error ? 'alert' : undefined} accessibilityLiveRegion="polite"
    style={[styles.message, error && styles.error]}>{message}</Text>;
}

export function SessionLoading() {
  return <AuthPage><MediLoopMark /><ActivityIndicator size="large" color={t.color.accent} /><Text style={styles.subtitle}>Opening MediLoop...</Text></AuthPage>;
}

export const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: t.color.background },
  scroll: { flexGrow: 1, justifyContent: 'center', padding: 24 },
  content: { width: '100%', maxWidth: 460, alignSelf: 'center', gap: 18 },
  brand: { color: t.color.accent, fontSize: 22, fontWeight: '700' },
  title: { color: t.color.text, fontSize: t.type.title, letterSpacing: -0.7, fontWeight: '700' },
  subtitle: { color: t.color.muted, fontSize: t.type.body, lineHeight: 23 },
  field: { gap: 8 },
  label: { color: t.color.text, fontSize: 16 },
  input: { color: t.color.text, backgroundColor: t.color.surface, borderColor: t.color.border, borderWidth: 1, borderRadius: t.radius.sm, padding: 14, fontSize: 16, minHeight: 50 },
  button: { backgroundColor: t.color.accent, borderRadius: t.radius.sm, minHeight: 50, padding: 14, alignItems: 'center', justifyContent: 'center' },
  secondary: { backgroundColor: t.color.surface, borderWidth: 1, borderColor: t.color.border },
  buttonText: { color: t.color.background, fontSize: 16, fontWeight: '700' },
  secondaryText: { color: t.color.text },
  dim: { opacity: 0.65 },
  message: { color: t.color.accent, fontSize: 15, lineHeight: 22 },
  error: { color: t.color.error },
  link: { minHeight: 48, color: t.color.accent, fontSize: 16, paddingVertical: 12, textAlign: 'center' },
});
