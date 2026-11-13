import { useCallback, useEffect, useMemo, useState } from 'react';
import { Linking, Text, View } from 'react-native';
import { Button, Card, useUI } from '@/design/primitives';
import { MotionPressable } from '@/design/motion';
import { LoopLoader } from '@/design/loop';
import { makeStyles, useTheme } from '@/design/theme';
import { FEATURE_ICONS } from '@/design/ux-model';
import { formatDate } from '@/lib/format-date';
import { getLanguage, ltr, tr, trValue } from '@/i18n';
import { locateNearby } from '@/features/nearby/nearby-location';
import { ChoiceChips } from './choice-chips';
import { useGuestMode } from '@/lib/guest-mode';
import { FeaturePage } from './feature-page';
import VolunteerMap from './volunteer-map';
import { pinColor } from './volunteer-map-colors';
import { fetchCampaigns, type CampaignResult } from './volunteer-service';
import snapshot from './data/uae-volunteer-places.json';
import checkedList from './data/uae-checked-places.json';
import { sourceSite, validCheckedPlaces, withCheckedPlaces } from './checked-places';
import {
  directionsUrl, EMIRATES, listOpportunities, OPPORTUNITY_TYPES, placeFromSnapshot, TYPE_LABELS, VOLUNTEERS_AE_URL,
  type Listed, type Opportunity, type OpportunityType, type Point, type SortKey,
} from './volunteer-model';

const NEAR_ME = 'Near me';
const SHOW = { closest: 'Closest to me', all: 'Show all opportunities' } as const;
const SORTS: Record<string, SortKey> = { Distance: 'distance', Type: 'type', Date: 'date' };
const ALL_TYPES = 'All types';
export const DROPOFF_NOTE = 'A drop-off point for donated goods, not a volunteering office. Check with the organisation what they accept before you go.';
const todayUAE = () => new Date(Date.now() + 4 * 3600_000).toISOString().slice(0, 10);

export function VolunteerScreen() {
  const ui = useUI(), t = useTheme(), s = useS();
  const guest = useGuestMode();
  const [where, setWhere] = useState<string>(EMIRATES[2].label); // Sharjah by default
  const [mine, setMine] = useState<Point | null>(null);
  const [locating, setLocating] = useState(false), [locError, setLocError] = useState<string | null>(null);
  const [show, setShow] = useState<string>(SHOW.closest);
  const [typeLabel, setTypeLabel] = useState(ALL_TYPES);
  const [sortLabel, setSortLabel] = useState('Distance');
  const [selected, setSelected] = useState<string | null>(null);
  const [campaigns, setCampaigns] = useState<CampaignResult | null>(null);
  const [openError, setOpenError] = useState(false);

  useEffect(() => { let alive = true; void fetchCampaigns().then(r => { if (alive) setCampaigns(r); }); return () => { alive = false; }; }, []);
  // Checked places (official source + check date) come first and replace the same OSM place; entries
  // without a valid source are never shown.
  const places = useMemo(() => withCheckedPlaces(
    (snapshot.places as unknown[]).map(r => placeFromSnapshot(r, getLanguage())).filter((o): o is Opportunity => !!o),
    validCheckedPlaces(checkedList.places, todayUAE()), getLanguage()), []);
  const emirate = EMIRATES.find(e => e.label === where) ?? null;
  const origin: Point = where === NEAR_ME && mine ? mine : emirate ?? EMIRATES[2];
  const type = (Object.entries(TYPE_LABELS).find(([, l]) => l === typeLabel)?.[0] ?? 'all') as OpportunityType | 'all';
  const items = useMemo(() => listOpportunities([...places, ...(campaigns?.status === 'ready' ? campaigns.items : [])], {
    origin, emirate: emirate?.id ?? null, mode: show === SHOW.all ? 'all' : 'closest', type, sort: SORTS[sortLabel], today: todayUAE(),
  }), [places, campaigns, origin, emirate, show, type, sortLabel]);
  const onSelect = useCallback((id: string) => setSelected(id), []);

  async function chooseWhere(next: string) {
    setSelected(null); setLocError(null); setWhere(next);
    if (next !== NEAR_ME || mine) return;
    setLocating(true);
    try { const fix = await locateNearby(); setMine({ latitude: fix.latitude, longitude: fix.longitude }); }
    catch { setLocError(tr('Your location is unavailable. Choose an emirate instead.')); setWhere(EMIRATES[2].label); }
    finally { setLocating(false); }
  }
  const open = (url: string | null) => { if (url) void Linking.openURL(url).catch(() => setOpenError(true)); };
  const typesPresent = OPPORTUNITY_TYPES.filter(k => [...places, ...(campaigns?.status === 'ready' ? campaigns.items : [])].some(o => o.type === k));

  return <FeaturePage title={tr('Volunteer Map')} subtitle={tr('Real places and campaigns, with their sources')} icon={FEATURE_ICONS.volunteer}>
    <ChoiceChips label={tr('Where')} options={[NEAR_ME, ...EMIRATES.map(e => e.label)]} value={where} onChange={v => void chooseWhere(v)} disabled={locating} />
    {!!locating && <LoopLoader size={32} label={tr('Finding your location')} />}
    {!!locError && <Text accessibilityRole="alert" style={ui.body}>{locError}</Text>}
    <ChoiceChips label={tr('Show')} options={[SHOW.closest, SHOW.all]} value={show} onChange={v => { setShow(v); setSelected(null); }} />
    <VolunteerMap origin={origin} items={items} selected={selected} onSelect={onSelect} />
    <View style={s.legend}>
      {(['blood_donation', 'red_crescent', 'donation_dropoff', 'volunteer_centre'] as const).map(k => <View key={k} style={s.legendItem}>
        <View style={[s.dot, { backgroundColor: pinColor(t, { kind: 'place', type: k } as Listed, false) }]} /><Text style={ui.caption}>{trValue(TYPE_LABELS[k])}</Text></View>)}
      <View style={s.legendItem}><View style={[s.dot, { backgroundColor: t.color.mintInk }]} /><Text style={ui.caption}>{tr('Campaign')}</Text></View>
    </View>
    <ChoiceChips label={tr('Type')} options={[ALL_TYPES, ...typesPresent.map(k => TYPE_LABELS[k])]} value={typeLabel} onChange={v => { setTypeLabel(v); setSelected(null); }} />
    <ChoiceChips label={tr('Sort by')} options={Object.keys(SORTS)} value={sortLabel} onChange={setSortLabel} />
    <Text style={ui.caption}>{tr('{count} opportunities', { count: items.length })}</Text>
    {campaigns === null && <LoopLoader size={28} label={tr('Loading campaigns')} />}
    {!!guest && <Text style={ui.caption}>{tr('Dated campaigns are shown once you have an account. Places on the map work without one.')}</Text>}
    {campaigns?.status === 'error' && <Text style={ui.caption}>{tr('Campaigns could not load. Places on the map are still shown.')}</Text>}
    {items.length === 0 && <Card style={s.card}><Text style={ui.heading}>{tr('Nothing here yet')}</Text>
      <Text style={ui.body}>{show === SHOW.closest ? tr('Nothing within 35 km. Try "Show all opportunities" or another emirate.') : tr('No opportunities match these filters.')}</Text></Card>}
    {items.map(o => <MotionPressable key={o.id} accessibilityRole="button" accessibilityLabel={o.title || tr('Unnamed place')}
      accessibilityState={{ selected: o.id === selected }} onPress={() => setSelected(o.id)} style={[s.card, s.item, o.id === selected && s.selected]}>
      <View style={s.head}>
        <View style={[s.dot, { backgroundColor: pinColor(t, o, false) }]} />
        <Text style={s.type}>{o.kind === 'campaign' ? tr('Campaign') + ' · ' : ''}{trValue(TYPE_LABELS[o.type])}</Text>
        {o.distanceKm !== null && <Text style={s.distance}>{tr('{km} km', { km: o.distanceKm < 10 ? o.distanceKm.toFixed(1) : Math.round(o.distanceKm) })}</Text>}
      </View>
      <Text style={ui.heading}>{o.title || tr('Unnamed place')}</Text>
      {!!o.organisation && <Text style={ui.body}>{o.organisation}</Text>}
      {!!o.startsOn && <Text style={ui.body}>{o.startsOn === o.endsOn ? formatDate(o.startsOn) : `${formatDate(o.startsOn)} – ${formatDate(o.endsOn!)}`}</Text>}
      {!!o.address && <Text style={ui.caption}>{o.address}</Text>}
      {!!o.emirate && <Text style={ui.caption}>{trValue(EMIRATES.find(e => e.id === o.emirate)!.label)}</Text>}
      {o.type === 'donation_dropoff' && <Text style={ui.body}>{tr(DROPOFF_NOTE)}</Text>}
      {o.kind === 'checked' && !!o.sourceUrl && <Text style={ui.caption}>{tr('Source: {site}, checked {date}', { site: ltr(sourceSite(o.sourceUrl) ?? o.sourceUrl), date: formatDate(o.checkedOn!) })}</Text>}
      {!!o.openingHours && <Text style={ui.caption}>{tr('Listed hours: {hours}', { hours: ltr(o.openingHours) })}{'\n'}{tr('Check with the facility; current opening is not verified.')}</Text>}
      {o.id === selected && <View style={s.actions}>
        {!!directionsUrl(o) && <Button title={tr('Directions')} icon="navigation" secondary onPress={() => open(directionsUrl(o))} />}
        {!!o.sourceUrl && <Button title={o.kind === 'place' ? tr('Website') : tr('Official page')} icon="external-link" secondary onPress={() => open(o.sourceUrl)} />}
      </View>}
    </MotionPressable>)}
    {!!openError && <Text accessibilityRole="alert" style={ui.body}>{tr('Could not open the link.')}</Text>}
    <Card style={s.card}>
      <Text style={ui.heading}>{tr('More opportunities on Volunteers.ae')}</Text>
      <Text style={ui.body}>{tr('The UAE national volunteering platform lists current events by emirate, with registration.')}</Text>
      <Button title={tr('Open Volunteers.ae')} icon="external-link" onPress={() => open(VOLUNTEERS_AE_URL)} />
    </Card>
    <Text style={ui.caption}>{tr('Never self-deploy to floods, fires, disaster zones or active rescue scenes. Join only organized, authorized opportunities. Blood donation eligibility and screening are determined by the official provider.')}</Text>
    <Text style={ui.caption}>{snapshot.dataDate ? tr('Places © OpenStreetMap contributors (ODbL), data as of {date}. Campaigns are added by MediLoop from official announcements; tap one to see its source.', { date: formatDate(snapshot.dataDate) })
      : tr('Map places are being prepared. Campaigns are added by MediLoop from official announcements.')}</Text>
  </FeaturePage>;
}
const useS = makeStyles(t => ({
  card: { gap: 8, padding: 18, borderRadius: t.radius.card, borderWidth: 1, borderColor: t.color.border, backgroundColor: t.color.surface },
  item: { gap: 6 },
  selected: { borderColor: t.color.accent, borderWidth: 2 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  type: { flex: 1, color: t.color.muted, fontSize: 13, fontWeight: '600' },
  distance: { color: t.color.text, fontSize: 14, fontWeight: '700', fontVariant: ['tabular-nums'] },
  dot: { width: 10, height: 10, borderRadius: 5 },
  legend: { flexDirection: 'row', flexWrap: 'wrap', gap: 14 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, paddingTop: 6 },
}));
