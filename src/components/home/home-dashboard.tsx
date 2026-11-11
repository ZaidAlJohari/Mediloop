import { UpcomingAppointments } from '@/features/appointments/upcoming-appointments';
import { EmergencyContacts } from '@/components/safety/emergency-contacts';
import { router } from 'expo-router';
import { RefreshControl, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button, Card, Chip, EmptyState, Icon, IconButton, LoadingCards, MediLoopHeader, PressableCard, SectionHeader, SourceBadge, ui } from '@/design/primitives';
import { METRIC_ICONS as metricIcons } from '@/design/ux-model';
import { theme as t } from '@/design/tokens';
import { dashboardRows, greeting, readingValue, recentActivity, snapshotState } from '@/features/home/dashboard-model';
import { useDashboard } from '@/features/home/use-dashboard';
import { HEALTH_METRICS, type HealthMeasurement, type HealthMetricType } from '@/types/health-measurement';

function addReading(metric?: HealthMetricType) {
  router.navigate({ pathname: '/health', params: { add: String(Date.now()), ...(metric ? { metric } : {}) } });
}
function MetricCard({ metric, row }: { metric: HealthMetricType; row?: HealthMeasurement }) {
  return <PressableCard label={row ? 'View ' + HEALTH_METRICS[metric].label + ' in Health' : 'Add ' + HEALTH_METRICS[metric].label}
    onPress={() => row ? router.navigate('/health') : addReading(metric)} style={[s.metricCard, { borderColor: t.metric[metric].border }]}>
    <View style={s.row}><View style={[s.metricIcon, { backgroundColor: t.metric[metric].surface }]}><Icon name={metricIcons[metric]} color={t.metric[metric].accent} /></View>{row ? <SourceBadge source={row.source} /> : <Icon name="plus" size={16} color={t.color.muted} />}</View>
    <Text style={s.metricName}>{HEALTH_METRICS[metric].label}</Text>
    {row ? <>
      <Text style={s.reading}>{readingValue(row)} <Text style={s.unit}>{row.unit}</Text></Text>
      <Text style={ui.caption}>{new Date(row.recorded_at).toLocaleString(undefined, { month: 'short', day: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit' })}</Text>
    </> : <>
      <Text style={s.noReading}>No reading yet</Text>
      <Text style={[s.addLink, { color: t.metric[metric].accent }]}>Add Reading</Text>
    </>}
  </PressableCard>;
}
export function MediAIEntry() {
  return <PressableCard label="Open Medi AI conversations" onPress={() => router.navigate('/ai')}
    style={s.aiCard}>
    <View style={s.row}><View style={s.inline}><View style={s.aiIcon}><Icon name="cpu" color={t.color.violet} size={24} /></View><View><Text style={ui.heading}>Medi AI</Text><Text style={s.aiEyebrow}>YOUR HEALTH ASSISTANT</Text></View></View><Chip label="CHAT" accent /></View>
    <Text style={[ui.body, { color: '#D5CFEB' }]}>A place for your health questions.</Text>
    <Text style={ui.caption}>Ask questions and pick up your saved conversations.</Text>
    <View style={s.inline}><Text style={s.aiLink}>Open Medi AI</Text><Icon name="arrow-up-right" color={t.color.violet} size={17} /></View>
  </PressableCard>;
}
export function HomeDashboard({ userId }: { userId: string }) {
  return <DashboardView data={useDashboard(userId)} />;
}
export function DashboardView({ data }: { data: ReturnType<typeof useDashboard> }) {
  const { width, fontScale } = useWindowDimensions();
  const columns = fontScale > 1.3 || width < 370 ? 1 : width >= 900 ? 3 : 2;
  const insets = useSafeAreaInsets();
  const rows = dashboardRows(Object.keys(HEALTH_METRICS) as HealthMetricType[], columns);
  const recent = recentActivity(data.health?.history ?? []);
  return <SafeAreaView edges={['top', 'left', 'right']} style={s.screen}>
    <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={[s.scroll, { paddingBottom: insets.bottom + 24 }]} refreshControl={<RefreshControl refreshing={data.loading && !!data.health}
      onRefresh={data.refresh} tintColor={t.color.accent} />} showsVerticalScrollIndicator={false}>
      <View style={s.content}>
        <View style={s.headerBlock}>
        <MediLoopHeader trailing={<IconButton label="Open your profile" icon="user" onPress={() => router.navigate('/profile')} />} />
        <View style={s.greeting}>
          <Text style={s.eyebrow}>{data.now.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' }).toUpperCase()}</Text>
          <Text style={s.greetingTitle}>{greeting(data.profile?.full_name, data.now)}</Text>
          <Text style={ui.body}>Your health, connected.</Text>
          {data.profileError && <Text style={ui.caption}>Your profile name could not be loaded. Refresh to retry.</Text>}
        </View>
        </View>
        <UpcomingAppointments now={data.now} />
        <View style={s.section}>
          <SectionHeader icon="grid" title="Quick Actions" />
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{gap:12}}>
            <Button title="Medi AI" icon="message-circle" secondary onPress={()=>router.navigate('/ai')}/>
            <Button title="Add Reading" icon="plus" onPress={()=>addReading()}/>
            <Button title="Nearby Care" icon="map-pin" secondary onPress={()=>router.navigate('/nearby')}/>
            <Button title="Medical Vault" icon="lock" secondary onPress={()=>router.navigate('/medical-vault')}/>
            <Button title="Appointments" icon="calendar" secondary onPress={()=>router.navigate('/appointments')}/>
            <Button title="Emergency" icon="shield" secondary onPress={()=>router.navigate({pathname:'/nearby',params:{emergency:String(Date.now())}})}/>
          </ScrollView>
        </View>
        <View style={s.section}>
          <SectionHeader icon="heart" title="Health Snapshot" action={data.loading ? 'Refreshing…' : 'Refresh'} onPress={data.refresh} />
          <Text style={ui.caption}>Your latest recorded measurements · no interpretation</Text>
          {data.healthError ? <EmptyState title="Your snapshot couldn’t load" detail="Check your connection and refresh. Your saved readings are unchanged."
            icon="wifi-off" action="Retry" onPress={data.refresh} /> :
            !data.health ? <LoadingCards /> : <>
              {snapshotState(data.health.latest) === 'empty' && <EmptyState title="Build your health picture"
                detail="Add your first measurements to start building your MediLoop health timeline."
                icon="activity" action="Add your first reading" onPress={() => addReading()} />}
              <View style={s.grid}>
                {rows.map((metrics) => <View key={metrics[0]} style={s.metricRow}>
                  {metrics.map((metric) => <MetricCard key={metric} metric={metric}
                    row={data.health?.latest.find((row) => row.metric_type === metric)} />)}
                </View>)}
              </View>
            </>}
        </View>
        <MediAIEntry />
        <EmergencyContacts />
        <View style={s.section}>
          <SectionHeader icon="clock" title="Recent Health Activity" action="View history" onPress={() => router.navigate('/health')} />
          {data.healthError ? <Text style={ui.body}>Activity is unavailable until your measurements reload.</Text> :
            !data.health ? <Text style={ui.body}>Loading recent activity…</Text> :
              !recent.length ? <Card><Text style={ui.body}>Your timeline starts with your first reading.</Text></Card> :
                <Card style={{ paddingVertical: 4 }}>{recent.map((row, index) => <View key={row.id}
                  style={[s.activity, index > 0 && s.activityBorder]}>
                  <View style={[s.activityIcon, { backgroundColor: t.metric[row.metric_type].surface }]}><Icon name={metricIcons[row.metric_type]} color={t.metric[row.metric_type].accent} size={18} /></View>
                  <View style={{ flex: 1, gap: 4 }}>
                    <View style={s.row}><Text style={s.metricName}>{HEALTH_METRICS[row.metric_type].label}</Text><SourceBadge source={row.source} /></View>
                    <Text style={s.activityValue}>{readingValue(row)} {row.unit}</Text>
                    <Text style={ui.caption}>{new Date(row.recorded_at).toLocaleString()}</Text>
                  </View>
                </View>)}</Card>}
        </View>
        <Card style={s.sources}>
          <View style={s.inline}><Icon name="edit-3" size={19} /><View style={{ flex: 1 }}><Text style={s.metricName}>Data Sources</Text><Text style={ui.caption}>Manual Entry</Text></View></View>
          <Chip label="AVAILABLE" accent />
        </Card>
        <Text style={s.footer}>Your readings. Your timeline. Your MediLoop.</Text>
      </View>
    </ScrollView>
  </SafeAreaView>;
}
const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: t.color.background },
  scroll: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 36 },
  content: { width: '100%', maxWidth: t.maxWidth, alignSelf: 'center', gap: t.space.xl },
  headerBlock: { gap: 12 },
  greeting: { gap: 6 },
  greetingTitle: { color: t.color.text, fontSize: 28, fontWeight: '700', letterSpacing: -0.5 },
  eyebrow: { color: t.color.accent, fontSize: 11, letterSpacing: 1.5, fontWeight: '600' },
  section: { gap: t.space.md },
  grid: { gap: 12 },
  metricRow: { flexDirection: 'row', alignItems: 'stretch', gap: 12 },
  // flex operates horizontally in metricRow; height comes only from intrinsic content.
  metricCard: { flex: 1, minWidth: 0, gap: 10, padding: 16, borderRadius: 22 },
  metricIcon: { width: 34, height: 34, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  inline: { flexDirection: 'row', alignItems: 'center', gap: 8, flexShrink: 1 },
  metricName: { color: t.color.text, fontSize: 14, fontWeight: '600', flexShrink: 1 },
  reading: { color: t.color.text, fontSize: t.type.reading, fontWeight: '700', letterSpacing: -0.6 },
  unit: { color: t.color.muted, fontSize: 14, fontWeight: '400', letterSpacing: 0 },
  noReading: { color: t.color.muted, fontSize: 18, paddingTop: 4 },
  addLink: { color: t.color.accent, fontSize: 13, fontWeight: '600' },


  aiCard: { backgroundColor: '#151E34', borderColor: '#494061', borderLeftWidth: 3, gap: 12 },
  aiEyebrow: { color: t.color.violet, fontSize: 10, letterSpacing: 0.8, marginTop: 4 },
  aiIcon: { backgroundColor: '#363051', width: 48, height: 48, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  aiLink: { color: t.color.violet, fontSize: 14, fontWeight: '600' },
  activity: { paddingVertical: 18, flexDirection: 'row', gap: 12 },
  activityBorder: { borderTopWidth: 1, borderColor: t.color.border },
  activityIcon: { width: 36, height: 36, backgroundColor: t.color.accentSurface, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  activityValue: { color: t.color.text, fontSize: 18, fontWeight: '600' },
  sources: { flexDirection: 'row', flexWrap: 'wrap', gap: 14, alignItems: 'center', justifyContent: 'space-between', padding: 18 },
  footer: { color: t.color.muted, fontSize: 12, textAlign: 'center' },
});
