import { Text, View } from 'react-native';
import { Button, Icon, useUI } from '@/design/primitives';
import { areaUrl } from './nearby-data';
import type { NearbyMapProps } from './nearby-map-types';
import { tr } from '@/i18n';

// Web/SSR fallback never imports a native map module or silently requests tiles.
export default function NearbyMap({ origin, onExternal }: NearbyMapProps) {
  const ui = useUI();
  return <View style={{ gap: 12, paddingVertical: 12 }}>
    <Icon name="map" size={24} />
    <Text style={ui.heading}>{tr('Explore this area')}</Text>
    <Text style={ui.body}>{tr('Use the list below, or open an interactive map in your browser.')}</Text>
    <Button title={tr('Open area in OpenStreetMap')} icon="external-link" secondary onPress={() => onExternal(areaUrl(origin))} />
  </View>;
}
