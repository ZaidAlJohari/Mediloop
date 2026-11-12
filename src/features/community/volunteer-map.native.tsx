import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import MapView, { Marker } from 'react-native-maps';
import type MapViewType from 'react-native-maps';
import { makeStyles, useTheme } from '@/design/theme';
import { tr } from '@/i18n';
import type { VolunteerMapProps } from './volunteer-map-types';
import { pinColor } from './volunteer-map-colors';

// Same padding on every side, so nothing to mirror in Arabic.
const EDGE = Object.fromEntries(['top', 'right', 'bottom', 'left'].map(side => [side, 40])) as Record<'top' | 'right' | 'bottom' | 'left', number>;

export default function VolunteerMap({ origin, items, selected, onSelect }: VolunteerMapProps) {
  const t = useTheme(), s = useS();
  const map = useRef<MapViewType>(null);
  const [ready, setReady] = useState(false);
  const pins = items.filter(o => o.latitude !== null && o.longitude !== null);
  useEffect(() => {
    if (!ready) return;
    const focus = pins.find(o => o.id === selected);
    if (focus) map.current?.animateToRegion({ latitude: focus.latitude!, longitude: focus.longitude!, latitudeDelta: 0.02, longitudeDelta: 0.02 }, 200);
    else map.current?.fitToCoordinates([origin, ...pins.map(o => ({ latitude: o.latitude!, longitude: o.longitude! }))],
      { edgePadding: EDGE, animated: true });
  }, [ready, selected, pins, origin]);
  return <View style={s.frame}>
    <MapView ref={map} style={StyleSheet.absoluteFill} onMapReady={() => setReady(true)} userInterfaceStyle={t.scheme}
      initialRegion={{ latitude: origin.latitude, longitude: origin.longitude, latitudeDelta: 0.5, longitudeDelta: 0.5 }}
      showsUserLocation={false} showsPointsOfInterests={false} rotateEnabled={false} pitchEnabled={false} toolbarEnabled={false}
      accessibilityLabel={tr('Volunteer map. All opportunities are also listed below.')}>
      <Marker coordinate={origin} title={tr('Search origin')} pinColor={t.color.ink} tracksViewChanges={false} />
      {pins.map(o => <Marker key={o.id} coordinate={{ latitude: o.latitude!, longitude: o.longitude! }} title={o.title || tr('Unnamed place')}
        pinColor={pinColor(t, o, o.id === selected)} tracksViewChanges={false} onPress={() => onSelect(o.id)} />)}
    </MapView>
  </View>;
}
const useS = makeStyles(t => ({ frame: { height: 320, overflow: 'hidden', borderRadius: t.radius.card, borderWidth: 1, borderColor: t.color.border, backgroundColor: t.color.surface } }));
