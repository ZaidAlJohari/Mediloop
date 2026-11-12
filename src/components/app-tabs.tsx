import { NativeTabs } from 'expo-router/unstable-native-tabs';
import { useTheme } from '@/design/theme';
import { PRIMARY_TABS } from '@/design/ux-model';
import { tr } from '@/i18n';

export default function AppTabs() {
  const theme = useTheme();
  return <NativeTabs backgroundColor={theme.color.surface} indicatorColor={theme.color.accentSurface} tintColor={theme.color.accent}
    iconColor={{ default: theme.color.muted, selected: theme.color.accent }}
    labelStyle={{ default: { color: theme.color.muted }, selected: { color: theme.color.accent } }}>
    {PRIMARY_TABS.map(tab => <NativeTabs.Trigger key={tab.name} name={tab.name}>
      <NativeTabs.Trigger.Icon sf={{ default: tab.sf, selected: tab.selectedSf }} md={tab.md} />
      <NativeTabs.Trigger.Label>{tr(tab.label)}</NativeTabs.Trigger.Label>
    </NativeTabs.Trigger>)}
  </NativeTabs>;
}
