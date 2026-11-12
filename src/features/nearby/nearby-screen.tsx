import { useCallback, useMemo, useRef, useState } from 'react';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { FlatList, Keyboard, Linking, Platform, Text, View } from 'react-native';
import { LoopLoader } from '@/design/loop';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { FormField } from '@/components/auth/auth-ui';
import { Button, Card, Icon, IconButton, PageHeader, SectionHeader, useUI } from '@/design/primitives';
import { MotionPressable, useMotion } from '@/design/motion';
import { makeStyles, useTheme } from '@/design/theme';
import { CATEGORIES, CATEGORY_LABELS, filterPlaces, formatDataDate, MAX_PLACES, RADII, safePhone, safeWebsite, type Place } from './nearby-data';
import { NEARBY_ERRORS } from './nearby-state';
import { useNearby } from './use-nearby';
import NearbyMap from './nearby-map';
import { PlaceCard } from './place-card';
import { EmergencyHub } from './emergency-hub';
import { FEATURE_ICONS } from '@/design/ux-model';
import { tr } from '@/i18n';

export function NearbyContent() {
  const { controller, state } = useNearby(), { animate } = useMotion(), insets = useSafeAreaInsets();
  const t = useTheme(), s = useSStyles(), ui = useUI();
  const [term, setTerm] = useState(''), [recenter, setRecenter] = useState(0), [mapVisible, setMapVisible] = useState(true), [linkError, setLinkError] = useState(false);
  const list = useRef<FlatList<Place>>(null), params = useLocalSearchParams<{ emergency?: string }>();
  const consumed = useRef<string | undefined>(undefined);
  useFocusEffect(useCallback(() => {
    setTerm(''); setLinkError(false); list.current?.scrollToOffset({ offset: 0, animated: false });
    if (typeof params.emergency === 'string' && consumed.current !== params.emergency) {
      consumed.current = params.emergency; controller.category('emergency');
      router.setParams({ emergency: undefined });
    }
  }, [controller, params.emergency]));
  const busy = state.phase === 'locating' || state.phase === 'loading';
  const filtered = useMemo(() => filterPlaces(state.result?.places ?? [], state.category, term), [state.result, state.category, term]);
  const selected = filtered.find(p => p.osmId === state.selected);
  const rows = useMemo(() => filtered.filter(p => p.osmId !== selected?.osmId), [filtered, selected]);
  const known = state.error && Object.hasOwn(NEARBY_ERRORS, state.error) ? NEARBY_ERRORS[state.error as keyof typeof NEARBY_ERRORS] : NEARBY_ERRORS.unavailable;
  const error = state.error ? { title: tr(known.title), detail: tr(known.detail) } : null;
  const onExternal = useCallback((url: string) => {
    const phone = url.startsWith('tel:') ? safePhone(url.slice(4)) : null;
    if (!(phone && url === 'tel:' + phone) && !safeWebsite(url)) { setLinkError(true); return; }
    setLinkError(false);
    void Linking.openURL(url).catch(() => setLinkError(true));
  }, []);
  const onSelect = useCallback((id: string) => {
    Keyboard.dismiss(); controller.select(id); list.current?.scrollToOffset({ offset: 0, animated: animate });
  }, [controller, animate]);
  const findEmergency = () => { setTerm(''); controller.category(state.category === 'emergency' ? 'all' : 'emergency'); };
  const accuracy = state.origin?.accuracy;
  return <SafeAreaView edges={['top', 'left', 'right']} style={s.page}>
    <FlatList ref={list} data={rows} keyExtractor={p => p.osmId} style={s.page}
      contentInsetAdjustmentBehavior="automatic" contentContainerStyle={[s.content, { paddingBottom: Math.max(100, insets.bottom + 40) }]}
      keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" initialNumToRender={6} maxToRenderPerBatch={8} windowSize={5}
      ItemSeparatorComponent={() => <View style={{ height: 12 }} />}
      ListHeaderComponent={<View style={s.header}>
        <PageHeader title={tr('Nearby Care')} subtitle={tr('Find care around you')} icon={FEATURE_ICONS.nearby} />
        <Button title={tr('Volunteer Map')} icon={FEATURE_ICONS.volunteer} secondary onPress={()=>router.navigate('/volunteer')} />
        <EmergencyHub active={state.category === 'emergency'} onFind={findEmergency} />
        {!state.origin && <Card style={s.compact}>
          <View style={s.inline}><Icon name="navigation" /><Text style={ui.heading}>{tr('Care starts nearby')}</Text></View>
          <Text style={ui.body}>{tr('Use a one-time location estimate to find hospitals, clinics, doctors and pharmacies.')}</Text>
          <Text style={ui.caption}>{tr('Care search runs on your phone using a built-in OpenStreetMap directory, so your location is not sent to a search service. The map provider still loads the area shown. Your location stays out of your profile and Medi AI.')}</Text>
          <Button title={state.phase === 'locating' ? tr('Finding your location') : tr('Use my location')} icon="navigation"
            loading={state.phase === 'locating'} disabled={busy} onPress={() => void controller.useLocation()} />
        </Card>}
        {!!state.origin && <View style={s.location}>
          <View style={s.flex}><Text style={s.label}>{tr('Your search area')}</Text>
            <Text style={ui.caption}>{typeof accuracy === 'number' ? tr(accuracy > 100 ? 'Approximate location · accuracy about {meters} m' : 'Location estimate · accuracy about {meters} m', { meters: Math.max(1, Math.round(accuracy)) }) : tr('Location accuracy unavailable')}</Text>
            <Text style={ui.caption}>{tr('Updated only when you request it.')}</Text></View>
          <IconButton label={tr('Use my location again')} icon="navigation" disabled={busy} onPress={() => void controller.useLocation()} />
          <IconButton label={tr('Refresh care results')} icon="refresh-cw" disabled={busy} onPress={() => void controller.refresh()} />
        </View>}
        <View style={s.group}>
          <Text style={s.label}>{tr('Search radius')}</Text>
          <View accessibilityRole="radiogroup" accessibilityLabel={tr('Search radius')} style={s.chips}>
            {RADII.map(radius => <MotionPressable key={radius} accessibilityRole="radio" accessibilityLabel={tr('{km} kilometers', { km: radius / 1000 })}
              accessibilityState={{ checked: state.radius === radius, disabled: busy }} disabled={busy} onPress={() => void controller.radius(radius)}
              style={({ pressed }) => [s.chip, state.radius === radius && s.activeChip, (pressed || busy) && s.dim]}>
              <Text style={[s.chipText, state.radius === radius && s.activeText]}>{tr('{km} km', { km: radius / 1000 })}</Text>
            </MotionPressable>)}
          </View>
        </View>
        <View accessibilityRole="radiogroup" accessibilityLabel={tr('Care categories')} style={s.chips}>
          {CATEGORIES.map(category => <MotionPressable key={category} accessibilityRole="radio" accessibilityLabel={CATEGORY_LABELS[category]}
            accessibilityState={{ checked: state.category === category }} onPress={() => { controller.category(category); setTerm(''); }}
            style={({ pressed }) => [s.chip, state.category === category && s.activeChip, pressed && s.dim]}>
            {category === 'emergency' && <Icon name={FEATURE_ICONS.emergency} size={15} color={state.category === category ? t.color.accent : t.color.muted} />}
            <Text style={[s.chipText, state.category === category && s.activeText]}>{tr(CATEGORY_LABELS[category])}</Text>
          </MotionPressable>)}
        </View>
        {!!error && <Card style={s.compact}>
          <Text accessibilityRole="alert" style={ui.heading}>{error.title}</Text><Text style={ui.body}>{error.detail}</Text>
          <Button title={tr('Retry')} icon="refresh-cw" secondary onPress={() => void (state.origin ? controller.refresh() : controller.useLocation())} />
          {!state.origin && Platform.OS !== 'web' && ['denied','services_disabled'].includes(state.error!) &&
            <Button title={tr('Open settings')} secondary onPress={() => { void Linking.openSettings().catch(() => setLinkError(true)); }} />}
        </Card>}
        {state.phase === 'loading' && <View accessibilityLiveRegion="polite" accessibilityState={{ busy: true }} style={s.inline}>
          <LoopLoader size={36} /><Text style={ui.body}>{tr('Finding care within {km} km…', { km: state.radius / 1000 })}</Text>
        </View>}
        {!!state.result && <>
          <FormField label={tr('Filter these results')} placeholder={tr('Name or type of care')} value={term} onChangeText={setTerm} maxLength={100}
            autoCorrect={false} returnKeyType="search" onSubmitEditing={Keyboard.dismiss} />
          <View style={s.location}><Text style={[s.label, s.flex]}>{filtered.length === 1 ? tr('1 place') : tr('{count} places', { count: filtered.length })}</Text>
            {Platform.OS !== 'web' && <IconButton label={mapVisible ? tr('Hide map and use list') : tr('Show map')} icon={mapVisible ? 'list' : 'map'} onPress={() => setMapVisible(v => !v)} />}
            {Platform.OS !== 'web' && mapVisible && <IconButton label={tr('Recenter map on search origin')} icon="crosshair" onPress={() => setRecenter(n => n + 1)} />}
          </View>
          {!!state.result.limited && <Text style={ui.caption}>{tr('Showing the {count} closest places in this busy area. This is not a complete directory.', { count: MAX_PLACES })}</Text>}
          {state.origin && mapVisible && <NearbyMap origin={state.origin} radius={state.radius} places={filtered} selected={selected?.osmId ?? null}
            recenter={recenter} onSelect={onSelect} onExternal={onExternal} />}
          {Platform.OS !== 'web' && filtered.length > 80 && mapVisible && <Text style={ui.caption}>{tr('Map shows up to 80 places. All fetched results are in the list.')}</Text>}
        <MotionPressable accessibilityRole="link" accessibilityLabel={tr('OpenStreetMap contributors and data license')} onPress={() => onExternal('https://www.openstreetmap.org/copyright')}
          style={({ pressed }) => [s.attribution, pressed && s.dim]}><Text style={s.source}>{tr('© OpenStreetMap contributors, ODbL')}</Text><Icon name="external-link" size={14} /></MotionPressable>
          {!!state.result.dataDate && <Text style={ui.caption}>{tr('Directory data as of {date}. Places may have opened, closed or moved since.', { date: formatDataDate(state.result.dataDate) })}</Text>}
          <Text style={ui.caption}>{tr('Distances are approximate straight-line distances, not travel distances. OSM coverage and facility details may be incomplete.')}</Text>
          {!!selected && <View style={s.group}><SectionHeader title={tr('Selected place')} action={tr('Clear selection')} onPress={() => controller.select(null)} />
            <PlaceCard place={selected} selected onSelect={onSelect} onExternal={onExternal} /></View>}
          {!filtered.length && <Card style={s.compact}>
            <Icon name={state.category === 'emergency' ? FEATURE_ICONS.emergency : FEATURE_ICONS.nearby} size={24} />
            <Text style={ui.heading}>{term ? tr('No matching places') : state.category === 'emergency' ? tr('No emergency-tagged care found') : tr('No care found in this search')}</Text>
            <Text style={ui.body}>{term ? tr('Try another name or clear your filter.') : state.category === 'emergency'
              ? tr('This does not mean emergency care is unavailable. OSM may be missing details. For immediate help, contact local emergency services.')
              : tr('Community mapping may be incomplete. Try another category or a larger radius.')}</Text>
            {term ? <Button title={tr('Clear filter')} secondary onPress={() => setTerm('')} /> : state.radius < 20000
              ? <Button title={tr('Search within {km} km', { km: state.radius === 5000 ? 10 : 20 })} secondary onPress={() => void controller.radius(state.radius === 5000 ? 10000 : 20000)} /> : null}
          </Card>}
          {!!rows.length && <SectionHeader title={selected ? tr('More nearby care') : tr('Closest first')} icon={FEATURE_ICONS.nearby} />}
        </>}
        {!!linkError && <Text accessibilityRole="alert" style={s.error}>{tr('This action could not open. Check that your device has a compatible app or browser.')}</Text>}
      </View>}
      renderItem={({ item }) => <PlaceCard place={item} selected={false} onSelect={onSelect} onExternal={onExternal} />}
      ListFooterComponent={<View style={s.footer}>

        <Text style={ui.caption}>{tr('Facility details are community-maintained, not endorsements or confirmation of care availability.')}</Text>
      </View>} />
  </SafeAreaView>;
}
const useSStyles = makeStyles(t => ({
  page: { flex: 1, backgroundColor: t.color.background },
  content: { padding: t.space.xl, width: '100%', maxWidth: 850, alignSelf: 'center' },
  header: { gap: t.space.xl, paddingBottom: 12 }, compact: { padding: 18, gap: 12 },
  inline: { flexDirection: 'row', gap: 10, alignItems: 'center', flexWrap: 'wrap' },
  location: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }, flex: { flex: 1, minWidth: 120, gap: 4 },
  label: { color: t.color.text, fontSize: 15, fontWeight: '600' }, group: { gap: 12 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { minHeight: 44, paddingHorizontal: 14, paddingVertical: 11, borderRadius: t.radius.pill, borderWidth: 1, borderColor: t.color.border, backgroundColor: t.color.surface, flexDirection: 'row', alignItems: 'center', gap: 6 },
  activeChip: { backgroundColor: t.color.accentSurface, borderColor: t.color.accent },
  chipText: { color: t.color.muted, fontSize: 13, fontWeight: '600', flexShrink: 1 }, activeText: { color: t.color.accent }, dim: { opacity: 0.65 },
  error: { color: t.color.error, fontSize: 15, lineHeight: 23 },
  footer: { paddingTop: 24, gap: 4 }, attribution: { minHeight: 44, flexDirection: 'row', gap: 6, alignItems: 'center', flexWrap: 'wrap' }, source: { color: t.color.accent, fontSize: 12 },
}));
