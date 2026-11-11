import { Text, View } from 'react-native';
import { Button, ui } from '@/design/primitives';
import { theme as t } from '@/design/tokens';
import { areaUrl } from './nearby-data';
import type { NearbyMapProps } from './nearby-map-types';
export function MapUnavailable({ origin, onExternal }: NearbyMapProps) {
  return <View style={{ gap: 12, padding: 18, borderRadius: t.radius.card, backgroundColor: t.color.surface }}><Text style={ui.heading}>Map unavailable</Text><Text style={ui.body}>Your care results and directions are still available in the list.</Text><Button title="Open area in OpenStreetMap" secondary onPress={() => onExternal(areaUrl(origin))} /></View>;
}
