import { Text } from 'react-native';
import { useUI, Card } from '@/design/primitives';
import { tr } from '@/i18n';
export default function VolunteerDemoMap(){const ui=useUI();return <Card><Text style={ui.body}>{tr('SAMPLE MAP - Web list preview')}</Text><Text style={ui.caption}>{tr('The example below has no real event location. No location permission is used.')}</Text></Card>;}
