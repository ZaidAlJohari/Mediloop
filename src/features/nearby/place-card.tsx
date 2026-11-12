import { memo } from 'react';
import { Platform, Text, View } from 'react-native';
import { Button, Icon, type IconName, useUI } from '@/design/primitives';
import { MotionPressable } from '@/design/motion';
import { makeStyles, useTheme } from '@/design/theme';
import { CATEGORY_LABELS, directionsUrl, formatDistance, osmUrl, placeName, type Place, type PlaceCategory } from './nearby-data';
import { FEATURE_ICONS } from '@/design/ux-model';
import { tr } from '@/i18n';
export const PLACE_ICONS: Record<PlaceCategory, IconName> = { hospital: 'plus-square', clinic: 'heart', doctors: 'user', pharmacy: 'package' };
export const PlaceCard = memo(function PlaceCard({ place, selected, onSelect, onExternal }: {
  place: Place; selected: boolean; onSelect: (id: string) => void; onExternal: (url: string) => void;
}) {
  const t = useTheme(), s = useSStyles(), ui = useUI();
  return <View style={[s.card, selected && s.selected]}>
    <MotionPressable accessibilityRole="button" accessibilityLabel={tr('Select {place} on map', { place: placeName(place) })}
      accessibilityState={{ selected }} onPress={() => onSelect(place.osmId)} style={({ pressed }) => [s.head, pressed && { opacity: 0.7 }]}>
      <View style={s.icon}><Icon name={PLACE_ICONS[place.category]} /></View>
      <View style={s.name}><Text style={s.title}>{placeName(place)}</Text>
        <Text style={ui.caption}>{tr(CATEGORY_LABELS[place.category])}{selected ? tr(' · Selected') : ''}</Text></View>
    </MotionPressable>
    <View style={s.meta}><Icon name="navigation" size={14} color={t.color.muted} /><Text style={ui.caption}>{tr('About {distance} straight-line', { distance: formatDistance(place.distanceMeters) })}</Text></View>
    {!!place.address && <Text style={ui.body}>{place.address}</Text>}
    {place.emergencyCapability === 'yes' && <View style={s.meta}><Icon name={FEATURE_ICONS.emergency} size={16} /><Text style={s.emergency}>{tr('Emergency tagged in OSM')}</Text></View>}
    {!!place.openingHours && <Text style={ui.caption}>{tr('Listed hours: {hours}', { hours: place.openingHours })}{'\n'}{tr('Check with the facility; current opening is not verified.')}</Text>}
    <View style={s.actions}>
      <View style={s.action}><Button title={tr('Directions')} icon="navigation" secondary onPress={() => onExternal(directionsUrl(place, Platform.OS === 'ios' ? 'ios' : 'other'))} /></View>
      {!!place.phone && <View style={s.action}><Button title={tr('Call')} icon="phone" secondary onPress={() => onExternal('tel:' + place.phone)} /></View>}
      {!!place.website && <View style={s.action}><Button title={tr('Website')} icon="external-link" secondary onPress={() => onExternal(place.website!)} /></View>}
    </View>
    <MotionPressable accessibilityRole="link" accessibilityLabel={tr('View OpenStreetMap source for {place}', { place: placeName(place) })}
      onPress={() => onExternal(osmUrl(place.osmId))} style={({ pressed }) => [s.source, pressed && { opacity: 0.7 }]}>
      <Text style={s.sourceText}>{tr('View OSM source')}</Text><Icon name="external-link" size={14} />
    </MotionPressable>
  </View>;
});
const useSStyles = makeStyles(t => ({
  card: { borderWidth: 1, borderColor: t.color.border, borderRadius: t.radius.card, backgroundColor: t.color.surface, padding: 18, gap: 10 },
  selected: { borderColor: t.color.accent }, head: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48 },
  icon: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center', backgroundColor: t.color.accentSurface, borderRadius: t.radius.sm },
  name: { flex: 1, minWidth: 0, gap: 4 }, title: { color: t.color.text, fontSize: 17, fontWeight: '600', lineHeight: 24 },
  meta: { flexDirection: 'row', alignItems: 'center', gap: 7, flexWrap: 'wrap' }, emergency: { color: t.color.accent, fontSize: 12, fontWeight: '600', flexShrink: 1 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 }, action: { flexGrow: 1, flexBasis: 110 },
  source: { minHeight: 44, flexDirection: 'row', gap: 5, alignItems: 'center', alignSelf: 'flex-start' },
  sourceText: { color: t.color.accent, fontSize: 12 },
}));
