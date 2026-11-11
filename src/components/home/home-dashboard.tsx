import { UpcomingAppointments, useUpcomingAppointments } from '@/features/appointments/upcoming-appointments';
import { EmergencyContacts } from '@/components/safety/emergency-contacts';
import { router } from 'expo-router';
import { RefreshControl, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button, Card, Chip, EmptyState, Icon, IconButton, LoadingCards, MediLoopHeader, PressableCard, SectionHeader, SourceBadge, ui, type IconName } from '@/design/primitives';
import { LoopLoader } from '@/design/loop';
import { METRIC_ICONS as metricIcons } from '@/design/ux-model';
import { theme as t } from '@/design/tokens';
import { dashboardRows, daySummary, greeting, nextAppointment, readingValue, recentActivity, relativeDay, snapshotState } from '@/features/home/dashboard-model';
import { useDashboard } from '@/features/home/use-dashboard';
import { HEALTH_METRICS, type HealthMeasurement, type HealthMetricType } from '@/types/health-measurement';

function addReading(metric?: HealthMetricType) {
  router.navigate({ pathname: '/health', params: { add: String(Date.now()), ...(metric ? { metric } : {}) } });
}
function MetricCard({ metric, row }: { metric: HealthMetricType; row?: HealthMeasurement }) {
  return <PressableCard label={row ? 'View ' + HEALTH_METRICS[metric].label + ' in Health' : 'Add ' + HEALTH_METRICS[metric].label}
    onPress={() => row ? router.navigate('/health') : addReading(metric)} style={s.metricCard}>
    <View style={s.row}><View style={[s.metricIcon, { backgroundColor: t.metric[metric].surface }]}><Icon name={metricIcons[metric]} color={t.metric[metric].accent} size={17} /></View>{row ? <SourceBadge source={row.source} /> : <Icon name="plus" size={16} color={t.color.muted} />}</View>
    <Text style={s.metricName}>{HEALTH_METRICS[metric].label}</Text>
    {row ? <>
      <Text style={s.reading}>{readingValue(row)} <Text style={s.unit}>{row.unit}</Text></Text>
      <Text style={ui.caption}>{new Date(row.recorded_at).toLocaleString(undefined, { month: 'short', day: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit' })}</Text>
    </> : <>
      <Text style={s.noReading}>No reading yet</Text>
      <Text style={[s.addLink, { color: t.metric[metric].accent }]}>Add reading</Text>
    </>}
  </PressableCard>;
}
// Medi AI appears where it helps: before a saved appointment it offers to draft questions.
// Only a fixed, generic starter is prefilled; appointment details never leave this screen.
export function MediAIEntry({ upcoming, now }: { upcoming: ReturnType<typeof nextAppointment>; now: Date }) {
  if (upcoming) {
    const when = new Date(upcoming.starts_at);
    return <Card style={s.aiCard}>
      <Text style={ui.eyebrow}>BEFORE YOUR APPOINTMENT</Text>
      <Text style={s.aiTitle}>{upcoming.provider}, {relativeDay(when, now)}</Text>
      <Text style={ui.body}>Write down what you want to ask while it is fresh. Medi AI can help you shape your questions. It does not see your appointment.</Text>
      <View style={s.actions}>
        <Button title="Draft questions" icon="edit-3" onPress={() => router.push({ pathname: '/ai-chat', params: { starter: 'visit' } })} />
        <Button title="Your conversations" secondary onPress={() => router.navigate('/ai')} />
      </View>
    </Card>;
  }
  return <PressableCard label="Open Medi AI conversations" onPress={() => router.navigate('/ai')} style={s.aiCard}>
    <Text style={ui.eyebrow}>MEDI AI</Text>
    <Text style={s.aiTitle}>A term on a report you don’t recognise?</Text>
    <Text style={ui.body}>Ask in plain words, or organise what you want to tell your doctor. General information, not a diagnosis.</Text>
    <View style={s.inline}><Text style={s.link}>Open Medi AI</Text><Icon name="arrow-right" size={16} /></View>
  </PressableCard>;
}
function Shortcut({ title, icon, onPress }: { title: string; icon: IconName; onPress: () => void }) {
  return <PressableCard label={title} onPress={onPress} style={s.shortcut}>
    <View style={s.shortcutIcon}><Icon name={icon} size={18} /></View><Text style={s.shortcutText}>{title}</Text>
  </PressableCard>;
}
export function HomeDashboard({ userId }: { userId: string }) {
  return <DashboardView data={useDashboard(userId)} />;
}
export function DashboardView({ data }: { data: ReturnType<typeof useDashboard> }) {
  const { width, fontScale } = useWindowDimensions();
  const columns = fontScale > 1.3 || width < 370 ? 1 : width >= 900 ? 3 : 2;
  const insets = useSafeAreaInsets();
  const appointments = useUpcomingAppointments(data.now);
  const rows = dashboardRows(Object.keys(HEALTH_METRICS) as HealthMetricType[], columns);
  const recent = recentActivity(data.health?.history ?? []);
  const day = daySummary({ now: data.now, appointments: appointments.rows, appointmentsPhase: appointments.phase,
    history: data.healthError ? null : data.health?.history ?? null, metricLabel: m => HEALTH_METRICS[m].label.toLowerCase() });
  const upcoming = appointments.phase === 'ready' ? nextAppointment(appointments.rows, data.now) : null;
  const refreshing = data.loading && !!data.health;
  return <SafeAreaView edges={['top', 'left', 'right']} style={s.screen}>
    <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={[s.scroll, { paddingBottom: insets.bottom + 24 }]} refreshControl={<RefreshControl refreshing={refreshing}
      onRefresh={data.refresh} tintColor={t.brand.sky} colors={[t.brand.sky, t.brand.mint]} />} showsVerticalScrollIndicator={false}>
      <View style={s.content}>
        <MediLoopHeader trailing={<IconButton label="Open your profile" icon="user" onPress={() => router.navigate('/profile')} />} />
        <View style={s.masthead}>
          <Text style={ui.eyebrow}>{data.now.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' }).toUpperCase()}</Text>
          <Text accessibilityRole="header" style={s.greeting}>{greeting(data.profile?.full_name, data.now)}.</Text>
          {data.profileError && <Text style={ui.caption}>Your profile name could not be loaded. Pull down to retry.</Text>}
        </View>
        {refreshing && <LoopLoader size={36} label="Refreshing your day" style={s.refresh} />}
        <View style={s.brief}>
          <View style={s.briefRule} />
          <View style={s.briefBody}>
            <Text style={s.briefTitle}>Your day</Text>
            {day.map(line => <View key={line.key} style={s.briefLine}>
              <Icon name={line.icon} size={16} color={t.color.mintInk} /><Text style={s.briefText}>{line.text}</Text>
            </View>)}
            {data.healthError && <Text style={ui.caption}>Your readings could not load. Pull down to retry.</Text>}
          </View>
        </View>
        <MediAIEntry upcoming={upcoming} now={data.now} />
        <View style={s.section}>
          <SectionHeader title="Shortcuts" />
          <View style={s.shortcuts}>
            <Shortcut title="Add reading" icon="plus" onPress={() => addReading()} />
            <Shortcut title="Nearby care" icon="map-pin" onPress={() => router.navigate('/nearby')} />
            <Shortcut title="Medical Vault" icon="lock" onPress={() => router.navigate('/medical-vault')} />
            <Shortcut title="Appointments" icon="calendar" onPress={() => router.navigate('/appointments')} />
            <Shortcut title="Emergency" icon="shield" onPress={() => router.navigate({ pathname: '/nearby', params: { emergency: String(Date.now()) } })} />
          </View>
        </View>
        <UpcomingAppointments now={data.now} appointments={appointments} />
        <View style={s.section}>
          <SectionHeader title="Latest measures" action={data.loading ? 'Refreshing…' : 'Refresh'} onPress={data.refresh} />
          <Text style={ui.caption}>Your most recent recorded values. MediLoop does not interpret them.</Text>
          {data.healthError ? <EmptyState title="Your measures couldn’t load" detail="Check your connection and refresh. Your saved readings are unchanged."
            icon="wifi-off" action="Retry" onPress={data.refresh} /> :
            !data.health ? <LoadingCards /> : <>
              {snapshotState(data.health.latest) === 'empty' && <EmptyState title="Start your timeline"
                detail="Add a reading you have taken, such as blood pressure or weight. It appears here and in Health."
                icon="activity" action="Add your first reading" onPress={() => addReading()} />}
              <View style={s.grid}>
                {rows.map((metrics) => <View key={metrics[0]} style={s.metricRow}>
                  {metrics.map((metric) => <MetricCard key={metric} metric={metric}
                    row={data.health?.latest.find((row) => row.metric_type === metric)} />)}
                </View>)}
              </View>
            </>}
        </View>
        <EmergencyContacts />
        <View style={s.section}>
          <SectionHeader title="Recent activity" action="View history" onPress={() => router.navigate('/health')} />
          {data.healthError ? <Text style={ui.body}>Activity is unavailable until your measurements reload.</Text> :
            !data.health ? <Text style={ui.body}>Loading recent activity…</Text> :
              !recent.length ? <Card><Text style={ui.body}>Your timeline starts with your first reading.</Text></Card> :
                <Card style={{ paddingVertical: 4 }}>{recent.map((row, index) => <View key={row.id}
                  style={[s.activity, index > 0 && s.activityBorder]}>
                  <View style={[s.activityIcon, { backgroundColor: t.metric[row.metric_type].surface }]}><Icon name={metricIcons[row.metric_type]} color={t.metric[row.metric_type].accent} size={17} /></View>
                  <View style={{ flex: 1, gap: 4 }}>
                    <View style={s.row}><Text style={s.metricName}>{HEALTH_METRICS[row.metric_type].label}</Text><SourceBadge source={row.source} /></View>
                    <Text style={s.activityValue}>{readingValue(row)} {row.unit}</Text>
                    <Text style={ui.caption}>{new Date(row.recorded_at).toLocaleString()}</Text>
                  </View>
                </View>)}</Card>}
        </View>
        <Card style={s.sources}>
          <View style={s.inline}><Icon name="edit-3" size={18} /><View style={{ flex: 1 }}><Text style={s.metricName}>Data sources</Text><Text style={ui.caption}>Manual entry</Text></View></View>
          <Chip label="AVAILABLE" accent />
        </Card>
        <Text style={s.footer}>Your readings. Your timeline. Your MediLoop.</Text>
      </View>
    </ScrollView>
  </SafeAreaView>;
}
const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: t.color.background },
  scroll: { paddingHorizontal: 20, paddingTop: 8, paddingBottom: 36 },
  content: { width: '100%', maxWidth: t.maxWidth, alignSelf: 'center', gap: t.space.xl },
  masthead: { gap: 10, paddingTop: 8 },
  greeting: { color: t.color.text, fontFamily: t.font.serif, fontSize: t.type.display, lineHeight: t.type.display * 1.12, letterSpacing: -0.6 },
  refresh: { alignSelf: 'flex-start' },
  brief: { flexDirection: 'row', gap: 16, backgroundColor: t.color.surface, borderRadius: t.radius.card, borderWidth: 1, borderColor: t.color.border, padding: 20 },
  briefRule: { width: 3, borderRadius: 2, backgroundColor: t.brand.mint },
  briefBody: { flex: 1, gap: 12 },
  briefTitle: { color: t.color.text, fontFamily: t.font.serif, fontSize: 22 },
  briefLine: { flexDirection: 'row', gap: 10, alignItems: 'flex-start' },
  briefText: { flex: 1, color: t.color.text, fontSize: 16, lineHeight: 24, marginTop: -4 },
  section: { gap: t.space.md },
  grid: { gap: 12 },
  metricRow: { flexDirection: 'row', alignItems: 'stretch', gap: 12 },
  // flex operates horizontally in metricRow; height comes only from intrinsic content.
  metricCard: { flex: 1, minWidth: 0, gap: 8, padding: 16 },
  metricIcon: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  inline: { flexDirection: 'row', alignItems: 'center', gap: 8, flexShrink: 1 },
  metricName: { color: t.color.text, fontSize: 14, fontWeight: '600', flexShrink: 1 },
  reading: { color: t.color.text, fontFamily: t.font.serif, fontSize: t.type.reading, letterSpacing: -0.4 },
  unit: { color: t.color.muted, fontFamily: undefined, fontSize: 14, letterSpacing: 0 },
  noReading: { color: t.color.muted, fontSize: 16, paddingTop: 4 },
  addLink: { fontSize: 13, fontWeight: '600' },
  aiCard: { gap: 10, backgroundColor: t.color.accentSurface, borderColor: t.color.accentBorder },
  aiTitle: { color: t.color.text, fontFamily: t.font.serif, fontSize: 22, lineHeight: 28 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, paddingTop: 4 },
  link: { color: t.color.accent, fontSize: 15, fontWeight: '600' },
  shortcuts: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  shortcut: { flexGrow: 1, flexBasis: 150, flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 12, paddingHorizontal: 14 },
  shortcutIcon: { width: 32, height: 32, borderRadius: 16, backgroundColor: t.color.accentSurface, alignItems: 'center', justifyContent: 'center' },
  shortcutText: { color: t.color.text, fontSize: 15, fontWeight: '600', flexShrink: 1 },
  activity: { paddingVertical: 16, flexDirection: 'row', gap: 12 },
  activityBorder: { borderTopWidth: 1, borderColor: t.color.border },
  activityIcon: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  activityValue: { color: t.color.text, fontSize: 18, fontWeight: '600' },
  sources: { flexDirection: 'row', flexWrap: 'wrap', gap: 14, alignItems: 'center', justifyContent: 'space-between', padding: 18 },
  footer: { color: t.color.muted, fontFamily: t.font.serif, fontStyle: 'italic', fontSize: 14, textAlign: 'center' },
});
