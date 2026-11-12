import { useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import MapView, { Marker } from 'react-native-maps';
import type MapViewType from 'react-native-maps';
import { makeStyles, useTheme } from '@/design/theme';
import { useMotion } from '@/design/motion';
import { markerPlaces, placeName } from './nearby-data';
import type { NearbyMapProps } from './nearby-map-types';
import { MapUnavailable as Unavailable } from './nearby-map-fallback';
import { tr } from '@/i18n';

export default function NativeMap(props: NearbyMapProps) {
  const map = useRef<MapViewType>(null), { animate } = useMotion();
  const t = useTheme(), s = useSStyles();
  const [ready, setReady] = useState(false), [failed, setFailed] = useState(false);
  const { origin, radius, places, selected, recenter, onSelect } = props;
  const previousRecenter = useRef(recenter);
  const span = Math.min(1, radius / 111000 * 2.6);
  const region = useMemo(() => ({ latitude: origin.latitude, longitude: origin.longitude, latitudeDelta: span,
    longitudeDelta: Math.min(8, span / Math.max(0.1, Math.cos(origin.latitude * Math.PI / 180))) }), [origin.latitude, origin.longitude, span]);
  useEffect(() => { const timer = setTimeout(() => { if (!ready) setFailed(true); }, 15000); return () => clearTimeout(timer); }, [ready]);
  useEffect(() => {
    if (!ready) return;
    const centerOnly = previousRecenter.current !== recenter; previousRecenter.current = recenter;
    const focus = centerOnly ? undefined : places.find(p => p.osmId === selected);
    map.current?.animateToRegion(focus ? { latitude: focus.latitude, longitude: focus.longitude, latitudeDelta: 0.015, longitudeDelta: 0.015 } : region, animate ? 180 : 0);
    // Region is derived from the explicit search, never from a continuous location subscription.
  }, [ready, selected, recenter, animate, places, region]);
  if (failed) return <Unavailable {...props} />;
  return <View style={s.frame}>
    <MapView ref={map} style={StyleSheet.absoluteFill} initialRegion={region} onMapReady={() => setReady(true)}
      userInterfaceStyle={t.scheme} showsUserLocation={false} showsMyLocationButton={false} showsPointsOfInterests={false}
      showsTraffic={false} toolbarEnabled={false} rotateEnabled={false} pitchEnabled={false}
      accessibilityLabel={tr('Healthcare map. All facilities are also available in the list below.')}>
      <Marker coordinate={{ latitude: origin.latitude, longitude: origin.longitude }} title={tr('Search origin')} description={tr('One-time location estimate')} pinColor={t.color.accent} tracksViewChanges={false} />
      {markerPlaces(places, selected).map(place => <Marker key={place.osmId} coordinate={{ latitude: place.latitude, longitude: place.longitude }}
        title={placeName(place)} description={place.osmId === selected ? tr('Selected facility') : tr('Select to view details below the map')}
        pinColor={place.osmId === selected ? t.color.accent : t.color.muted} tracksViewChanges={false}
        onPress={() => onSelect(place.osmId)} />)}
    </MapView>
  </View>;
}
const useSStyles = makeStyles(t => ({ frame: { height: 280, overflow: 'hidden', borderRadius: t.radius.card, borderWidth: 1, borderColor: t.color.border, backgroundColor: t.color.surface } }));
