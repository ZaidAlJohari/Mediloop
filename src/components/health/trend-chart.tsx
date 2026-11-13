// Trend chart for one measurement type, drawn with react-native-svg from recorded readings only.
// Tap/drag (or hover on web) to read a point's value and time. No normal ranges, targets or
// interpretation. Fewer than two readings in the range: a friendly empty state, never filler.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Platform, Text, View, type GestureResponderEvent, type LayoutChangeEvent } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import Svg, { Circle, G, Line, Path } from 'react-native-svg';
import { Button, useUI } from '@/design/primitives';
import { MotionPressable, useMotion } from '@/design/motion';
import { makeStyles, useTheme } from '@/design/theme';
import { LoopLoader } from '@/design/loop';
import { isRTL, ltr, tr } from '@/i18n';
import { formatDate, formatDateTime } from '@/lib/format-date';
import { HEALTH_METRICS, metricLabel, type HealthMeasurement, type HealthMetricType } from '@/types/health-measurement';
import { fetchSeries } from '@/features/health/health-service';
import { chartPoints, monotonePath, nearestIndex, RANGES, rangeStart, scale, type ChartRange } from '@/features/health/chart-model';

const RANGE_LABELS = { '7d': '7 days', '30d': '30 days', '90d': '90 days', all: 'All' } as const;
const HEIGHT = 200;

function useSeries(userId: string, metric: HealthMetricType, range: ChartRange) {
  const [state, setState] = useState<{ key: string; rows: HealthMeasurement[]; truncated: boolean; error: boolean } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const key = `${metric}:${range}:${attempt}`;
  useEffect(() => {
    if (!userId) return;
    let active = true;
    fetchSeries(userId, metric, rangeStart(range, new Date()))
      .then(r => { if (active) setState({ key, rows: r.rows, truncated: r.truncated, error: false }); })
      .catch(() => { if (active) setState({ key, rows: [], truncated: false, error: true }); });
    return () => { active = false; };
  }, [userId, metric, range, key]);
  return { data: state?.key === key ? state : null, retry: useCallback(() => setAttempt(a => a + 1), []) };
}

/** `sample` renders given rows without loading (labelled SAMPLE design previews only). */
export function TrendChart({ userId, metric, sample }: { userId: string; metric: HealthMetricType; sample?: HealthMeasurement[] }) {
  const t = useTheme(), s = useStyles(), ui = useUI();
  const { animate } = useMotion();
  const [range, setRange] = useState<ChartRange>('30d');
  const [width, setWidth] = useState(0);
  const [selected, setSelected] = useState<number | null>(null);
  const loaded = useSeries(sample ? '' : userId, metric, range);
  // Memoised so the chart points are not recomputed on every render when a sample is shown.
  const sampleData = useMemo(() => sample ? { key: '', rows: sample, truncated: false, error: false } : null, [sample]);
  const data = sampleData ?? loaded.data, retry = loaded.retry;
  const rtl = isRTL();
  const points = useMemo(() => data ? chartPoints(metric, data.rows, range, new Date()) : [], [data, metric, range]);
  const layout = { width, height: HEIGHT, padL: rtl ? 12 : 44, padR: rtl ? 44 : 12, top: 12, bottom: 10, rtl };
  const geo = useMemo(() => points.length >= 2 && width > 0 ? scale(points, layout) : null, [points, width, rtl]); // eslint-disable-line react-hooks/exhaustive-deps
  const unit = HEALTH_METRICS[metric].unit;
  const colors = metric === 'blood_pressure' ? [t.metric.blood_pressure.accent, t.color.mintInk] : [t.metric[metric].accent];
  const lines = geo ? colors.map((_, li) => monotonePath(geo.scaled.map(p => ({ x: p.x, y: p.ys[li] })))) : [];
  const pick = useCallback((x: number) => { if (geo) setSelected(nearestIndex(geo.scaled, x)); }, [geo]);
  const onTouch = (e: GestureResponderEvent) => pick(e.nativeEvent.locationX);
  const selectedPoint = selected !== null && points[selected] ? points[selected] : null;
  const valueText = (vals: number[]) => ltr(metric === 'blood_pressure' ? `${vals[0]} / ${vals[1]} ${unit}` : `${vals[0]} ${unit}`);
  const last = points[points.length - 1];
  const summary = points.length >= 2 && last ? tr('{metric}: {count} readings from {from} to {to}. Latest {value} on {date}.',
    { metric: metricLabel(metric), count: points.length, from: formatDate(points[0].recorded_at), to: formatDate(last.recorded_at), value: valueText(last.values), date: formatDateTime(last.recorded_at) }) : '';
  const hover = Platform.OS === 'web' ? { onMouseMove: (e: { nativeEvent: { offsetX?: number } }) => { if (typeof e.nativeEvent.offsetX === 'number') pick(e.nativeEvent.offsetX); } } : {};

  return <View style={s.wrap}>
    <View accessibilityRole="tablist" style={s.ranges}>
      {RANGES.map(r => <MotionPressable key={r} accessibilityRole="tab" accessibilityState={{ selected: range === r }} onPress={() => { setRange(r); setSelected(null); }}
        style={[s.range, range === r && s.rangeOn]}><Text style={[s.rangeText, range === r && s.rangeTextOn]}>{tr(RANGE_LABELS[r])}</Text></MotionPressable>)}
    </View>
    <View style={s.readout} accessibilityLiveRegion="polite">
      {selectedPoint ? <>
        <Text style={s.readValue}>{valueText(selectedPoint.values)}</Text>
        <Text style={ui.caption}>{formatDateTime(selectedPoint.recorded_at)}</Text>
      </> : <Text style={ui.caption}>{points.length >= 2 ? tr('Tap or drag on the chart to see a reading.') : ' '}</Text>}
    </View>
    <View style={s.chart} onLayout={(e: LayoutChangeEvent) => setWidth(Math.round(e.nativeEvent.layout.width))}>
      {!data ? <LoopLoader size={40} label={tr('Loading chart')} />
        : data.error ? <View style={s.center}><Text style={ui.body}>{tr('The chart could not load. Check your connection and try again.')}</Text><Button title={tr('Try again')} secondary onPress={retry} /></View>
        : points.length < 2 ? <View style={s.center}><Text style={ui.body}>{tr('Not enough readings in this range to draw a trend. Add at least two readings, or choose a longer range.')}</Text></View>
        : geo && <Animated.View entering={animate ? FadeIn.duration(260) : undefined} accessible accessibilityRole="image" accessibilityLabel={summary}
          onStartShouldSetResponder={() => true} onResponderGrant={onTouch} onResponderMove={onTouch} {...hover}>
          <Svg width={width} height={HEIGHT}>
            {geo.ticks.map(v => <G key={v}>
              <Line x1={layout.padL} x2={width - layout.padR} y1={geo.yOf(v)} y2={geo.yOf(v)} stroke={t.color.border} strokeWidth={1} />
            </G>)}
            {selected !== null && geo.scaled[selected] && <Line x1={geo.scaled[selected].x} x2={geo.scaled[selected].x} y1={layout.top} y2={HEIGHT - layout.bottom} stroke={t.color.accentBorder} strokeWidth={1.5} />}
            {lines.map((d, li) => <Path key={li} d={d} fill="none" stroke={colors[li]} strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="round" />)}
            {geo.scaled.map((p, i) => p.ys.map((y, li) => <Circle key={`${i}-${li}`} cx={p.x} cy={y} r={selected === i ? 6 : points.length > 60 ? 0 : 3}
              fill={selected === i ? colors[li] : t.color.surface} stroke={colors[li]} strokeWidth={2} />))}
          </Svg>
          {/* Axis numbers as normal text (system font, like the rest of the app) in the label gutter.
              SVG coordinates are physical, so the gutter side is chosen explicitly from rtl. */}
          {geo.ticks.map(v => <View key={v} pointerEvents="none" style={[s.tick, { top: geo.yOf(v) - 9, [rtl ? 'right' : 'left']: 0, width: (rtl ? layout.padR : layout.padL) - 8 }]}>
            <Text style={s.tickText}>{ltr(String(v))}</Text>
          </View>)}
        </Animated.View>}
    </View>
    {points.length >= 2 && !!data && !data.error && <View style={s.dates}>
      <Text style={ui.caption}>{formatDate(points[0].recorded_at)}</Text><Text style={ui.caption}>{formatDate(last.recorded_at)}</Text>
    </View>}
    {metric === 'blood_pressure' && points.length >= 2 && <View style={s.legend}>
      <View style={s.legendItem}><View style={[s.swatch, { backgroundColor: colors[0] }]} /><Text style={ui.caption}>{tr('Systolic')}</Text></View>
      <View style={s.legendItem}><View style={[s.swatch, { backgroundColor: colors[1] }]} /><Text style={ui.caption}>{tr('Diastolic')}</Text></View>
    </View>}
    {!!data?.truncated && <Text style={ui.caption}>{tr('Showing the most recent 500 readings in this range.')}</Text>}
    <Text style={ui.caption}>{tr('Your recorded values only. MediLoop does not show normal ranges or interpret trends.')}</Text>
  </View>;
}

/** Small trend line for Home cards. Hidden unless there are at least two real readings. */
export function Sparkline({ rows, metric, width = 120, height = 28 }: { rows: readonly HealthMeasurement[]; metric: HealthMetricType; width?: number; height?: number }) {
  const t = useTheme();
  const points = chartPoints(metric, rows, '30d', new Date()).slice(-20);
  if (points.length < 2) return null;
  const geo = scale(points, { width, height, padL: 2, padR: 2, top: 3, bottom: 3, rtl: isRTL() });
  return <View accessible={false} importantForAccessibility="no-hide-descendants" pointerEvents="none">
    <Svg width={width} height={height}>
      <Path d={monotonePath(geo.scaled.map(p => ({ x: p.x, y: p.ys[0] })))} fill="none" stroke={t.metric[metric].accent} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  </View>;
}

const useStyles = makeStyles(t => ({
  wrap: { gap: 10 },
  ranges: { flexDirection: 'row', gap: 6, padding: 4, borderRadius: t.radius.pill, backgroundColor: t.color.elevated, alignSelf: 'flex-start' },
  range: { minHeight: 36, minWidth: 52, paddingHorizontal: 12, borderRadius: t.radius.pill, alignItems: 'center', justifyContent: 'center' },
  rangeOn: { backgroundColor: t.color.surface, borderWidth: 1, borderColor: t.color.border },
  rangeText: { color: t.color.muted, fontSize: 13, fontWeight: '600' },
  rangeTextOn: { color: t.color.text },
  readout: { minHeight: 40, gap: 2, justifyContent: 'center' },
  readValue: { color: t.color.text, fontSize: 20, fontWeight: '700' },
  chart: { height: HEIGHT, justifyContent: 'center' },
  center: { gap: 12, alignItems: 'flex-start', paddingHorizontal: 4 },
  legend: { flexDirection: 'row', gap: 16 },
  dates: { flexDirection: 'row', justifyContent: 'space-between' },
  tick: { position: 'absolute', height: 18, justifyContent: 'center', alignItems: 'flex-end' },
  tickText: { color: t.color.muted, fontSize: 11 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  swatch: { width: 14, height: 4, borderRadius: 2 },
}));
