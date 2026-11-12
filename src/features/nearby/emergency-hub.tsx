import { Text, View } from 'react-native';
import { Button, Card, Icon, useUI } from '@/design/primitives';
import { useTheme } from '@/design/theme';
import { FEATURE_ICONS } from '@/design/ux-model';

// Independent from location and profile data; a future private offline card can be
// added behind a separate explicit action without exposing medical details here.
export function EmergencyHub({ active, onFind }: { active: boolean; onFind: () => void }) {
  const t = useTheme(), ui = useUI();
  return <Card style={{ padding: 18, gap: 12 }}>
    <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
      <Icon name={FEATURE_ICONS.emergency} size={22} /><Text accessibilityRole="header" style={ui.heading}>Emergency help</Text>
    </View>
    <Text style={[ui.body, { color: t.color.text }]}>If you need immediate help, contact your local emergency services.</Text>
    <Text style={ui.caption}>MediLoop cannot dispatch help. OSM emergency tags may be incomplete or out of date.</Text>
    <Button title={active ? 'Show all care' : 'Find emergency-tagged care'} icon={active ? FEATURE_ICONS.nearby : FEATURE_ICONS.emergency} secondary onPress={onFind} />
  </Card>;
}
