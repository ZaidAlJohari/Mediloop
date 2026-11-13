import Feather from '@expo/vector-icons/Feather';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import type { ComponentProps, PropsWithChildren } from 'react';
import { ActivityIndicator, Text, View, type StyleProp, type TextProps, type ViewStyle } from 'react-native';
import { router, usePathname } from 'expo-router';
import { useGuestMode } from '@/lib/guest-mode';
import { startAccountCreation } from '@/features/auth/guest-actions';

import { sourceLabel } from '@/features/home/dashboard-model';
import { makeStyles, useTheme } from './theme';
import type { Theme } from './tokens';
import { MotionPressable } from './motion';
import { BrandMark, LoopLoader, Wordmark } from './loop';
import { isRTL, tr } from '@/i18n';

// Feather is the app's icon set. The few glyphs it lacks come from MaterialCommunityIcons under
// our own name (e.g. a bathroom scale for weight).
const EXTRA_ICONS = { scale: 'scale-bathroom', pill: 'pill' } as const satisfies Record<string, ComponentProps<typeof MaterialCommunityIcons>['name']>;
export type IconName = ComponentProps<typeof Feather>['name'] | keyof typeof EXTRA_ICONS;
// Glyphs that point along the reading direction are mirrored in right-to-left languages.
export const DIRECTIONAL_ICONS: ReadonlySet<string> = new Set(['arrow-left', 'arrow-right', 'chevron-left', 'chevron-right', 'arrow-up-left',
  'corner-down-left', 'corner-down-right', 'log-out', 'share']);
export function Icon({ name, size = 20, color }: { name: IconName; size?: number; color?: string }) {
  const t = useTheme();
  color ??= t.color.accent;
  const style = isRTL() && DIRECTIONAL_ICONS.has(name) ? { transform: [{ scaleX: -1 }] } : undefined;
  return Object.hasOwn(EXTRA_ICONS, name)
    ? <MaterialCommunityIcons name={EXTRA_ICONS[name as keyof typeof EXTRA_ICONS]} size={size} color={color} style={style} accessible={false} />
    : <Feather name={name as ComponentProps<typeof Feather>['name']} size={size} color={color} style={style} accessible={false} />;
}
export function Card({ children, style }: PropsWithChildren<{ style?: StyleProp<ViewStyle> }>) {
  const s = useS();
  return <View style={[s.card, style]}>{children}</View>;
}
export function Button({ title, onPress, icon, secondary = false, disabled = false, loading = false, destructive = false }: {
  title: string; onPress: () => void; icon?: IconName; secondary?: boolean; disabled?: boolean; loading?: boolean; destructive?: boolean;
}) {
  const t = useTheme(), s = useS();
  return <MotionPressable accessibilityRole="button" accessibilityLabel={title} accessibilityState={{ disabled: disabled || loading, busy: loading }}
    disabled={disabled || loading} onPress={onPress}
    style={({ pressed }) => [s.button, secondary && s.secondary, destructive && s.destructive, (pressed || disabled || loading) && s.pressed]}>
    {loading ? <ActivityIndicator color={destructive ? t.color.error : secondary ? t.color.accent : t.color.onAccent} /> : icon && <Icon name={icon} color={destructive ? t.color.error : secondary ? t.color.accent : t.color.onAccent} size={18} />}
    <Text style={[s.buttonText, secondary && { color: t.color.text }, destructive && { color: t.color.error }]}>{title}</Text>
  </MotionPressable>;
}
/** `quiet`: no fill or border (toolbars, list rows); still a 44 pt target. */
export function IconButton({ label, icon, onPress, disabled = false, loading = false, quiet = false }: {
  label: string; icon: IconName; onPress: () => void; disabled?: boolean; loading?: boolean; quiet?: boolean;
}) {
  const t = useTheme(), s = useS();
  return <MotionPressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled: disabled || loading, busy: loading }}
    disabled={disabled || loading} onPress={onPress} style={({ pressed, hovered }) => [s.iconButton, quiet && s.quiet, quiet && (pressed || hovered) && s.quietActive, (pressed || disabled) && s.pressed]}>
    <>{loading ? <ActivityIndicator color={t.color.accent} /> : <Icon name={icon} color={t.color.text} />}</>
  </MotionPressable>;
}
export function PressableCard({ children, label, onPress, style }: PropsWithChildren<{
  label: string; onPress: () => void; style?: StyleProp<ViewStyle>;
}>) {
  const s = useS();
  return <MotionPressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress}
    style={({ pressed }) => [s.card, style, pressed && s.pressed]}>{children}</MotionPressable>;
}
export function Chip({ label, accent = false }: { label: string; accent?: boolean }) {
  const t = useTheme(), s = useS();
  return <View style={[s.chip, accent && { backgroundColor: t.color.accentSurface }]}>
    <Text style={[s.chipText, accent && { color: t.color.accent }]}>{label}</Text>
  </View>;
}
export function SourceBadge({ source }: { source: string }) {
  const t = useTheme(), s = useS();
  return <View accessibilityLabel={tr('Source: {source}', { source: sourceLabel(source) })} style={s.source}>
    <Icon name={source === 'manual' ? 'edit-3' : 'link'} size={11} color={t.color.muted} />
    <Text style={s.chipText}>{sourceLabel(source).toUpperCase()}</Text>
  </View>;
}
export function SectionHeader({ title, action, onPress, icon }: { title: string; action?: string; onPress?: () => void; icon?: IconName }) {
  const s = useS();
  return <View style={s.sectionHeader}>
    <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center', flexShrink: 1 }}>{!!icon && <Icon name={icon} size={19} />}<Text accessibilityRole="header" style={[s.heading, { flexShrink: 1 }]}>{title}</Text></View>
    {action && onPress && <MotionPressable onPress={onPress} accessibilityRole="button" accessibilityLabel={action}
      style={({ pressed }) => [s.link, pressed && s.pressed]}>
      <Text style={s.linkText}>{action}</Text><Icon name="arrow-right" size={16} />
    </MotionPressable>}
  </View>;
}
export function EmptyState({ title, detail, icon, action, onPress }: {
  title: string; detail: string; icon: IconName; action?: string; onPress?: () => void;
}) {
  const t = useTheme(), s = useS();
  return <Card style={{ gap: t.space.lg }}>
    <View style={s.iconTile}><Icon name={icon} size={24} /></View>
    <Text style={s.heading}>{title}</Text><Text style={s.body}>{detail}</Text>
    {action && onPress && <Button title={action} onPress={onPress} icon="plus" />}
  </Card>;
}
// Editorial page masthead: small icon eyebrow, bold title, plain-language subtitle, hairline rule.
export function PageHeader({ title, subtitle, icon }: { title: string; subtitle: string; icon: IconName }) {
  const t = useTheme(), s = useS(), ui = useUI();
  return <View style={s.masthead}>
    <View style={s.eyebrowRow}><Icon name={icon} size={15} color={t.color.accent} /><View style={s.loopRule} /></View>
    <Text accessibilityRole="header" style={ui.title}>{title}</Text>
    <Text style={ui.body}>{subtitle}</Text>
    <GuestBanner />
  </View>;
}
export const GUEST_BANNER_TEXT = 'Guest preview. Create an account to save your data.';
/** Small notice under every page title while looking around as a guest. */
export function GuestBanner() {
  const guest = useGuestMode(), pathname = usePathname();
  const t = useTheme(), s = useS();
  if (!guest) return null;
  return <View style={s.guest} accessibilityRole="summary">
    <Icon name="eye" size={16} color={t.color.accent} />
    <Text style={s.guestText}>{tr(GUEST_BANNER_TEXT)}</Text>
    <MotionPressable accessibilityRole="button" accessibilityLabel={tr('Create account')} onPress={() => void startAccountCreation(pathname)}
      style={({ pressed }) => [s.guestAction, pressed && s.pressed]}>
      <Text style={s.guestActionText}>{tr('Create account')}</Text>
    </MotionPressable>
  </View>;
}
export function LoadingCards() {
  const s = useS();
  return <View accessibilityLabel={tr('Loading health snapshot')} accessibilityState={{ busy: true }} style={{ gap: 12 }}>
    <View style={s.loadingRow}><LoopLoader size={40} /><Text style={s.body}>{tr('Loading your health snapshot')}</Text></View>
    <View style={s.skeleton} /><View style={s.skeleton} />
  </View>;
}
export function MediLoopMark({ width = 44 }: { width?: number }) {
  return <BrandMark width={width} />;
}
// Future deeper screens can keep a normal Back button and use the mark as a separate Home shortcut.
export function MediLoopHeader({ back = false, trailing }: { back?: boolean; trailing?: React.ReactNode }) {
  const s = useS();
  return <View style={s.sectionHeader}>
    <View style={s.brandRow}>
      {!!back && <IconButton label={tr('Back')} icon="arrow-left" onPress={() => router.canGoBack() ? router.back() : router.navigate('/')} />}
      <MotionPressable accessibilityRole="button" accessibilityLabel={tr('MediLoop Home')} onPress={() => router.navigate('/')}
        style={({ pressed }) => [s.brandRow, pressed && s.pressed]}>
        <MediLoopMark width={40} /><Wordmark size={20} />
      </MotionPressable>
    </View>
    {trailing}
  </View>;
}
const uiStyles = (t: Theme) => ({
  title: { color: t.color.text, fontSize: t.type.title, lineHeight: t.type.title * 1.15, fontWeight: '700', letterSpacing: -0.7 },
  heading: { color: t.color.text, fontSize: t.type.heading, fontWeight: '600', letterSpacing: -0.2 },
  body: { color: t.color.muted, fontSize: t.type.body, lineHeight: 23 },
  caption: { color: t.color.muted, fontSize: t.type.caption, lineHeight: 18 },
  eyebrow: { color: t.color.accent, fontSize: t.type.eyebrow, fontWeight: '700', letterSpacing: 1.4 },
} as const);
/** Shared text styles for the active theme: `const ui = useUI();` */
export const useUI = makeStyles(uiStyles);
/** Themed text for places hooks can't reach (class error boundaries). */
export function UIText({ variant = 'body', style, ...props }: TextProps & { variant?: 'title' | 'heading' | 'body' | 'caption' | 'eyebrow' }) {
  const ui = useUI();
  return <Text {...props} style={[ui[variant], style]} />;
}
const useS = makeStyles(t => ({
  ...uiStyles(t),
  card: { backgroundColor: t.color.surface, borderRadius: t.radius.card, borderWidth: 1, borderColor: t.color.border, padding: t.space.xl },
  button: { minHeight: 48, paddingHorizontal: 18, paddingVertical: 12, borderRadius: t.radius.pill, backgroundColor: t.color.ink, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  destructive: { backgroundColor: t.color.errorSurface, borderColor: t.color.errorBorder, borderWidth: 1 },
  secondary: { backgroundColor: t.color.surface, borderColor: t.color.border, borderWidth: 1 },
  buttonText: { color: t.color.onAccent, fontSize: 15, fontWeight: '600', flexShrink: 1 },
  iconButton: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center', backgroundColor: t.color.surface, borderWidth: 1, borderColor: t.color.border },
  quiet: { width: 44, height: 44, borderRadius: 22, backgroundColor: 'transparent', borderColor: 'transparent' },
  quietActive: { backgroundColor: t.color.elevated },
  pressed: { opacity: 0.72 },
  chip: { paddingVertical: 5, paddingHorizontal: 10, borderRadius: t.radius.pill, backgroundColor: t.color.elevated, alignSelf: 'flex-start' },
  chipText: { fontSize: 10, fontWeight: '700', letterSpacing: 0.7, color: t.color.muted, flexShrink: 1 },
  source: { flexDirection: 'row', gap: 5, alignItems: 'center', paddingVertical: 5, flexShrink: 1 },
  sectionHeader: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  loadingRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  link: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 4 },
  linkText: { color: t.color.accent, fontSize: 14, fontWeight: '600' },
  iconTile: { width: 44, height: 44, borderRadius: 14, backgroundColor: t.color.accentSurface, alignItems: 'center', justifyContent: 'center' },
  skeleton: { height: 120, backgroundColor: t.color.surface, borderRadius: t.radius.card, borderWidth: 1, borderColor: t.color.border },
  brandRow: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 48 },
  masthead: { gap: 8 },
  guest: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginTop: 4, paddingVertical: 8, paddingHorizontal: 12,
    borderRadius: t.radius.sm, borderWidth: 1, borderColor: t.color.accentBorder, backgroundColor: t.color.accentSurface },
  guestText: { flex: 1, minWidth: 180, color: t.color.text, fontSize: t.type.caption, lineHeight: 18 },
  guestAction: { minHeight: 36, justifyContent: 'center', paddingHorizontal: 4 },
  guestActionText: { color: t.color.accent, fontSize: t.type.caption, fontWeight: '700' },
  eyebrowRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  loopRule: { flex: 1, height: 1, backgroundColor: t.color.border },
}));
