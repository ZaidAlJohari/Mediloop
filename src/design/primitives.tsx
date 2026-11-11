import Feather from '@expo/vector-icons/Feather';
import type { ComponentProps, PropsWithChildren } from 'react';
import { ActivityIndicator, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { router } from 'expo-router';

import { sourceLabel } from '@/features/home/dashboard-model';
import { theme as t } from './tokens';
import { MotionPressable } from './motion';

export type IconName = ComponentProps<typeof Feather>['name'];
export function Icon({ name, size = 20, color = t.color.accent }: { name: IconName; size?: number; color?: string }) {
  return <Feather name={name} size={size} color={color} accessible={false} />;
}
export function Card({ children, style }: PropsWithChildren<{ style?: StyleProp<ViewStyle> }>) {
  return <View style={[s.card, style]}>{children}</View>;
}
export function Button({ title, onPress, icon, secondary = false, disabled = false, loading = false, destructive = false }: {
  title: string; onPress: () => void; icon?: IconName; secondary?: boolean; disabled?: boolean; loading?: boolean; destructive?: boolean;
}) {
  return <MotionPressable accessibilityRole="button" accessibilityLabel={title} accessibilityState={{ disabled: disabled || loading, busy: loading }}
    disabled={disabled || loading} onPress={onPress}
    style={({ pressed }) => [s.button, secondary && s.secondary, destructive && s.destructive, (pressed || disabled || loading) && s.pressed]}>
    {loading ? <ActivityIndicator color={secondary || destructive ? t.color.text : t.color.background} /> : icon && <Icon name={icon} color={destructive ? t.color.error : secondary ? t.color.accent : t.color.background} size={18} />}
    <Text style={[s.buttonText, (secondary || destructive) && { color: t.color.text }]}>{title}</Text>
  </MotionPressable>;
}
export function IconButton({ label, icon, onPress, disabled = false, loading = false }: {
  label: string; icon: IconName; onPress: () => void; disabled?: boolean; loading?: boolean;
}) {
  return <MotionPressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled: disabled || loading, busy: loading }}
    disabled={disabled || loading} onPress={onPress} style={({ pressed }) => [s.iconButton, (pressed || disabled) && s.pressed]}>
    <>{loading ? <ActivityIndicator color={t.color.accent} /> : <Icon name={icon} color={t.color.text} />}</>
  </MotionPressable>;
}
export function PressableCard({ children, label, onPress, style }: PropsWithChildren<{
  label: string; onPress: () => void; style?: StyleProp<ViewStyle>;
}>) {
  return <MotionPressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress}
    style={({ pressed }) => [s.card, style, pressed && s.pressed]}>{children}</MotionPressable>;
}
export function Chip({ label, accent = false }: { label: string; accent?: boolean }) {
  return <View style={[s.chip, accent && { backgroundColor: t.color.accentSurface }]}>
    <Text style={[s.chipText, accent && { color: t.color.accent }]}>{label}</Text>
  </View>;
}
export function SourceBadge({ source }: { source: string }) {
  return <View accessibilityLabel={'Source: ' + sourceLabel(source)} style={s.source}>
    <Icon name={source === 'manual' ? 'edit-3' : 'link'} size={11} color={t.color.muted} />
    <Text style={s.chipText}>{sourceLabel(source).toUpperCase()}</Text>
  </View>;
}
export function SectionHeader({ title, action, onPress, icon }: { title: string; action?: string; onPress?: () => void; icon?: IconName }) {
  return <View style={s.sectionHeader}>
    <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center', flexShrink: 1 }}>{icon && <Icon name={icon} size={19} />}<Text accessibilityRole="header" style={[s.heading, { flexShrink: 1 }]}>{title}</Text></View>
    {action && onPress && <MotionPressable onPress={onPress} accessibilityRole="button" accessibilityLabel={action}
      style={({ pressed }) => [s.link, pressed && s.pressed]}>
      <Text style={s.linkText}>{action}</Text><Icon name="arrow-up-right" size={16} />
    </MotionPressable>}
  </View>;
}
export function EmptyState({ title, detail, icon, action, onPress }: {
  title: string; detail: string; icon: IconName; action?: string; onPress?: () => void;
}) {
  return <Card style={{ gap: t.space.lg }}>
    <View style={s.iconTile}><Icon name={icon} size={24} /></View>
    <Text style={s.heading}>{title}</Text><Text style={s.body}>{detail}</Text>
    {action && onPress && <Button title={action} onPress={onPress} icon="plus" />}
  </Card>;
}
export function PageHeader({ title, subtitle, icon }: { title: string; subtitle: string; icon: IconName }) {
  return <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
    <View style={s.iconTile}><Icon name={icon} size={25} /></View>
    <View style={{ flex: 1, gap: 5 }}><Text accessibilityRole="header" style={ui.title}>{title}</Text><Text style={ui.body}>{subtitle}</Text></View>
  </View>;
}
export function LoadingCards() {
  return <View accessibilityLabel="Loading health snapshot" accessibilityState={{ busy: true }} style={{ gap: 12 }}>
    <View style={s.sectionHeader}><ActivityIndicator color={t.color.accent} /><Text style={s.body}>Loading your health snapshot</Text></View>
    <View style={s.skeleton} /><View style={s.skeleton} />
  </View>;
}
export function MediLoopMark() {
  return <View style={s.mark}><Icon name="activity" size={25} color={t.color.accent} /></View>;
}
// Future deeper screens can keep a normal Back button and use the mark as a separate Home shortcut.
export function MediLoopHeader({ back = false, trailing }: { back?: boolean; trailing?: React.ReactNode }) {
  return <View style={s.sectionHeader}>
    <View style={s.brandRow}>
      {back && <IconButton label="Back" icon="arrow-left" onPress={() => router.canGoBack() ? router.back() : router.navigate('/')} />}
      <MotionPressable accessibilityRole="button" accessibilityLabel="MediLoop Home" onPress={() => router.navigate('/')}
        style={({ pressed }) => [s.brandRow, pressed && s.pressed]}>
        <MediLoopMark /><Text style={s.brand}>MediLoop</Text>
      </MotionPressable>
    </View>
    {trailing}
  </View>;
}
export const ui = StyleSheet.create({
  title: { color: t.color.text, fontSize: t.type.title, fontWeight: '700', letterSpacing: -0.7 },
  heading: { color: t.color.text, fontSize: t.type.heading, fontWeight: '600' },
  body: { color: t.color.muted, fontSize: t.type.body, lineHeight: 23 },
  caption: { color: t.color.muted, fontSize: t.type.caption, lineHeight: 18 },
});
const s = StyleSheet.create({
  ...ui,
  card: { backgroundColor: t.color.surface, borderRadius: t.radius.card, borderWidth: 1, borderColor: t.color.border, padding: t.space.xl },
  button: { minHeight: 48, paddingHorizontal: 18, paddingVertical: 12, borderRadius: t.radius.sm, backgroundColor: t.color.accent, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  destructive: { backgroundColor: '#38272B', borderColor: t.color.error, borderWidth: 1 },
  secondary: { backgroundColor: t.color.elevated, borderColor: t.color.border, borderWidth: 1 },
  buttonText: { color: t.color.background, fontSize: 15, fontWeight: '700', flexShrink: 1 },
  iconButton: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center', backgroundColor: t.color.surface, borderWidth: 1, borderColor: t.color.border },
  pressed: { opacity: 0.72 },
  chip: { paddingVertical: 5, paddingHorizontal: 10, borderRadius: t.radius.pill, backgroundColor: t.color.elevated, alignSelf: 'flex-start' },
  chipText: { fontSize: 10, fontWeight: '700', letterSpacing: 0.7, color: t.color.muted, flexShrink: 1 },
  source: { flexDirection: 'row', gap: 5, alignItems: 'center', paddingVertical: 5, flexShrink: 1 },
  sectionHeader: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  link: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 4 },
  linkText: { color: t.color.accent, fontSize: 13, fontWeight: '600' },
  iconTile: { width: 48, height: 48, borderRadius: 14, backgroundColor: t.color.accentSurface, alignItems: 'center', justifyContent: 'center' },
  skeleton: { height: 144, backgroundColor: t.color.surface, borderRadius: t.radius.card, borderWidth: 1, borderColor: t.color.border },
  mark: { width: 44, height: 44, borderRadius: 15, backgroundColor: t.color.accentSurface, borderColor: '#245B55', borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  brandRow: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 48 },
  brand: { color: t.color.text, fontSize: 21, fontWeight: '700', letterSpacing: -0.4 },
});
