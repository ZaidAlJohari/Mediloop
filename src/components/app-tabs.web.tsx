import { Tabs, TabList, TabTrigger, TabSlot, type TabTriggerSlotProps } from 'expo-router/ui';
import { Pressable, Text, View, type PressableProps } from 'react-native';
import { Icon, type IconName } from '@/design/primitives';
import { makeStyles, useTheme } from '@/design/theme';
import { PRIMARY_TABS } from '@/design/ux-model';
import { tr } from '@/i18n';

export default function AppTabs() {
  const s = useSStyles();
  return <Tabs style={s.container}>
    <TabSlot style={s.content} />
    <TabList asChild><View style={s.tabList}>
      {PRIMARY_TABS.map(tab => <TabTrigger key={tab.name} name={tab.name} href={tab.href} asChild>
        <TabButton icon={tab.icon}>{tr(tab.label)}</TabButton>
      </TabTrigger>)}
    </View></TabList>
  </Tabs>;
}
function TabButton({ children, isFocused, icon, ...props }: TabTriggerSlotProps & { icon: IconName }) {
  const t = useTheme(), s = useSStyles();
  return <Pressable {...(props as PressableProps)} accessibilityLabel={String(children)} accessibilityState={{ selected: isFocused }}
    style={({ pressed }) => [s.button, isFocused && s.selected, pressed && { opacity: 0.7 }]}>
    <Icon name={icon} size={21} color={isFocused ? t.color.ink : t.color.muted} />
    <Text style={[s.label, isFocused && { color: t.color.ink }]}>{children}</Text>
    <View style={[s.dot, isFocused && s.dotOn]} />
  </Pressable>;
}
const useSStyles = makeStyles(t => ({
  container: { flex: 1 }, content: { flex: 1 },
  tabList: { flexDirection: 'row', padding: 6, gap: 4, backgroundColor: t.color.surface, borderTopWidth: 1, borderColor: t.color.border },
  button: { flex: 1, minWidth: 0, minHeight: 58, paddingVertical: 8, gap: 3, borderRadius: 12, justifyContent: 'center', alignItems: 'center' },
  selected: {},
  dot: { width: 5, height: 5, borderRadius: 3, backgroundColor: 'transparent' },
  dotOn: { backgroundColor: t.brand.mint },
  label: { color: t.color.muted, fontSize: 11, fontWeight: '600', textAlign: 'center' },
}));
