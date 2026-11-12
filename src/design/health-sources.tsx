import { Platform, Text, View } from 'react-native';
import { Card, Chip, Icon, SectionHeader, useUI } from './primitives';
import { makeStyles, useTheme } from './theme';
import { HEALTH_SOURCES } from './ux-model';
import { tr, trValue } from '@/i18n';

export function HealthSources() {
  const t = useTheme(), s = useSStyles(), ui = useUI();
  return <Card style={{ gap: 16 }}>
    <SectionHeader title={tr('Connected health sources')} icon="link" />
    <Text style={ui.caption}>{tr('External sources are not connected. No data is syncing.')}</Text>
    {HEALTH_SOURCES.filter(source => source.name !== 'Health Connect' || Platform.OS !== 'ios').map(source => <View key={source.name} style={s.row}>
      <Icon name={source.icon} color={source.available ? t.color.accent : t.color.muted} size={19} />
      <Text style={[ui.body, s.name]}>{trValue(source.name)}</Text>
      <Chip label={trValue(source.status).toUpperCase()} accent={source.available} />
    </View>)}
  </Card>;
}
const useSStyles = makeStyles(t => ({
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, alignItems: 'center' },
  name: { flexGrow: 1, flexShrink: 1, color: t.color.text },
}));
