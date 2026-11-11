import { Platform, StyleSheet, Text, View } from 'react-native';
import { Card, Chip, Icon, SectionHeader, ui } from './primitives';
import { theme as t } from './tokens';
import { HEALTH_SOURCES } from './ux-model';

export function HealthSources() {
  return <Card style={{ gap: 16 }}>
    <SectionHeader title="Connected health sources" icon="link" />
    <Text style={ui.caption}>External sources are not connected. No data is syncing.</Text>
    {HEALTH_SOURCES.filter(source => source.name !== 'Health Connect' || Platform.OS !== 'ios').map(source => <View key={source.name} style={s.row}>
      <Icon name={source.icon} color={source.available ? t.color.accent : t.color.muted} size={19} />
      <Text style={[ui.body, s.name]}>{source.name}</Text>
      <Chip label={source.status} accent={source.available} />
    </View>)}
  </Card>;
}
const s = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, alignItems: 'center' },
  name: { flexGrow: 1, flexShrink: 1, color: t.color.text },
});
