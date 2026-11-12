// The loop is MediLoop's signature: the infinity ribbon from the logo, reused as the loader, the
// opening animation and the progress mark. The loader is a sky→mint gradient comet travelling the
// real figure-eight path (react-native-svg), driven by Reanimated on the UI thread: one shared
// value, a dash pattern whose period equals the path length (no seam), and a wrap-safe easing.
// Motion respects Reduce Motion and stops when unmounted or the app is in the background.
import { useEffect, useId, useMemo } from 'react';
import { Image, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { Easing, cancelAnimation, useAnimatedProps, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import Svg, { Defs, LinearGradient, Path, Stop } from 'react-native-svg';
import { makeStyles, useTheme } from './theme';
import { brand } from './tokens';
import { useMotion } from './motion';
import { loopEase, loopGeometry } from './loop-path';
import { tr } from '@/i18n';

const markSource = require('../../assets/images/mediloop-mark.png');
const MARK_RATIO = 174 / 360;
const AnimatedPath = Animated.createAnimatedComponent(Path);
export const LOOP_PERIOD_MS = 1700;

/** Sky → mist → mint, left to right, as on the logo ribbon. SVG ids must be unique per page. */
export function RibbonGradient({ id }: { id: string }) {
  return <Defs><LinearGradient id={id} x1="0" y1="0" x2="1" y2="0">
    <Stop offset="0" stopColor={brand.sky} /><Stop offset="0.55" stopColor={brand.mist} /><Stop offset="1" stopColor={brand.mint} />
  </LinearGradient></Defs>;
}
export function useSvgId(prefix: string) {
  return prefix + useId().replace(/[^a-zA-Z0-9_-]/g, '');
}

export function BrandMark({ width = 44, style }: { width?: number; style?: StyleProp<ViewStyle> }) {
  return <View style={style} accessible={false}>
    <Image source={markSource} style={{ width, height: Math.round(width * MARK_RATIO) }} resizeMode="contain" />
  </View>;
}

export function Wordmark({ size = 21 }: { size?: number }) {
  const t = useTheme(), s = useSStyles();
  return <Text accessibilityRole="header" accessibilityLabel="MediLoop" style={[s.word, { fontSize: size }]}>
    Medi<Text style={{ color: t.color.loopInk }}>Loop</Text>
  </Text>;
}

// Comet layers: a bright head and two fainter, thinner, longer tails sharing the same leading
// edge, which reads as one tapered ribbon of light.
const COMET = [
  { length: 0.7, width: 0.42, opacity: 0.07 },
  { length: 0.56, width: 0.56, opacity: 0.14 },
  { length: 0.43, width: 0.7, opacity: 0.28 },
  { length: 0.31, width: 0.86, opacity: 0.55 },
  { length: 0.2, width: 1, opacity: 1 },
] as const;
function CometLayer({ d, total, stroke, gradient, layer, progress }: {
  d: string; total: number; stroke: number; gradient: string; layer: typeof COMET[number]; progress: { value: number };
}) {
  const seg = total * layer.length;
  const animatedProps = useAnimatedProps(() => ({ strokeDashoffset: seg - loopEase(progress.value) * total }));
  return <AnimatedPath d={d} fill="none" stroke={`url(#${gradient})`} strokeWidth={stroke * layer.width} strokeLinecap="round"
    strokeLinejoin="round" strokeOpacity={layer.opacity} strokeDasharray={[seg, total - seg]} animatedProps={animatedProps} />;
}

export function LoopLoader({ size = 56, label, style }: { size?: number; label?: string; style?: StyleProp<ViewStyle> }) {
  const { animate } = useMotion();
  const t = useTheme(), s = useSStyles();
  const gradient = useSvgId('loop');
  const stroke = Math.max(2.5, size / 11);
  const geo = useMemo(() => loopGeometry(size, 0.46, stroke / 2 + 1), [size, stroke]);
  const progress = useSharedValue(0);
  useEffect(() => {
    if (!animate) { cancelAnimation(progress); progress.value = 0; return; }
    progress.value = 0;
    progress.value = withRepeat(withTiming(1, { duration: LOOP_PERIOD_MS, easing: Easing.linear }), -1, false);
    return () => cancelAnimation(progress);
  }, [animate, progress]);
  return <View accessibilityRole="progressbar" accessibilityLabel={label ?? tr('Loading')} accessibilityState={{ busy: true }}
    style={[{ alignItems: 'center', gap: 12 }, style]}>
    <Svg width={geo.width} height={geo.height}>
      <RibbonGradient id={gradient} />
      <Path d={geo.d} fill="none" stroke={animate ? t.color.accentBorder : `url(#${gradient})`} strokeWidth={stroke * (animate ? 0.55 : 1)}
        strokeLinejoin="round" strokeLinecap="round" />
      {animate && COMET.map((layer, i) => <CometLayer key={i} d={geo.d} total={geo.length} stroke={stroke} gradient={gradient} layer={layer} progress={progress} />)}
    </Svg>
    {!!label && <Text style={s.label}>{label}</Text>}
  </View>;
}

/** Factual progress only (e.g. messages used of a real allowance). Never a health goal. */
export function LoopProgress({ value, max, label, detail }: { value: number; max: number; label: string; detail?: string }) {
  const s = useSStyles();
  const safeMax = Math.max(1, max), clamped = Math.min(safeMax, Math.max(0, value)), pct = clamped / safeMax;
  return <View accessible accessibilityRole="progressbar" accessibilityLabel={label}
    accessibilityValue={{ min: 0, max: safeMax, now: clamped, text: detail }} style={{ gap: 8 }}>
    <View style={s.progressHead}>
      <Text style={s.progressLabel}>{label}</Text>
      {!!detail && <Text style={s.label}>{detail}</Text>}
    </View>
    <View style={s.track}>
      <View style={[s.fill, { width: `${pct * 100}%` }]} />
      {pct > 0 && <View style={[s.cap, { start: `${pct * 100}%` }]} />}
    </View>
  </View>;
}

const useSStyles = makeStyles(t => ({
  word: { color: t.color.wordmark, fontWeight: '700', letterSpacing: -0.4 },
  label: { color: t.color.muted, fontSize: t.type.caption, lineHeight: 18 },
  progressHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: 8, flexWrap: 'wrap' },
  progressLabel: { color: t.color.text, fontSize: 14, fontWeight: '600' },
  track: { height: 6, borderRadius: 3, backgroundColor: t.color.elevated, overflow: 'visible', justifyContent: 'center' },
  fill: { height: 6, borderRadius: 3, backgroundColor: t.brand.sky },
  cap: { position: 'absolute', width: 10, height: 10, marginStart: -5, borderRadius: 5, backgroundColor: t.brand.mint, borderWidth: 2, borderColor: t.color.surface },
}));
