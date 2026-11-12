// The loop is MediLoop's signature: the infinity ribbon from the logo, reused as the loader,
// the in-content refresh indicator and the progress mark. Pure React Native Animated (native
// driver), no SVG dependency. Motion respects Reduce Motion and app background state.
import { useEffect, useState } from 'react';
import { Animated, Image, Platform, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { makeStyles, useTheme } from './theme';
import { brand } from './tokens';
import { useMotion } from './motion';

const markSource = require('../../assets/images/mediloop-mark.png');
const MARK_RATIO = 174 / 360;

/** Points along a figure-eight made of two touching circles, starting at the crossing. */
export function loopPath(radius: number, samples = 48) {
  const xs: number[] = [], ys: number[] = [], input: number[] = [];
  for (let i = 0; i <= samples; i++) {
    const u = i / samples, half = u < 0.5, a = (half ? u : u - 0.5) * 2 * 2 * Math.PI;
    // Left circle counter-clockwise from angle 0, right circle clockwise from angle pi.
    xs.push(half ? -radius + radius * Math.cos(a) : radius - radius * Math.cos(a));
    ys.push(half ? -radius * Math.sin(a) : -radius * Math.sin(a));
    input.push(u);
  }
  return { input, xs, ys };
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

const TRAIL = [0, 0.035, 0.07, 0.105];
const TRAIL_COLORS = [brand.sky, brand.mist, brand.mint, brand.mint];
export function LoopLoader({ size = 56, label, style }: { size?: number; label?: string; style?: StyleProp<ViewStyle> }) {
  const { animate } = useMotion();
  const s = useSStyles();
  const [progress] = useState(() => new Animated.Value(0));
  const stroke = Math.max(1.5, size / 28), r = (size - stroke) / 4, dot = Math.max(4, size / 9);
  const cx = 2 * r + stroke / 2, cy = r + stroke / 2, ring = 2 * r + stroke;
  const [path] = useState(() => loopPath(r));
  useEffect(() => {
    progress.setValue(0);
    if (!animate) return;
    const animation = Animated.loop(Animated.timing(progress, { toValue: 1, duration: 1800, useNativeDriver: Platform.OS !== 'web', isInteraction: false }));
    animation.start();
    return () => { animation.stop(); progress.setValue(0); };
  }, [animate, progress]);
  return <View accessibilityRole="progressbar" accessibilityLabel={label ?? 'Loading'} accessibilityState={{ busy: true }}
    style={[{ alignItems: 'center', gap: 12 }, style]}>
    <View style={{ width: 4 * r + stroke, height: ring }}>
      <View style={[s.ring, { width: ring, height: ring, borderRadius: ring / 2, borderWidth: stroke, left: 0, top: 0 }]} />
      <View style={[s.ring, { width: ring, height: ring, borderRadius: ring / 2, borderWidth: stroke, left: 2 * r, top: 0 }]} />
      {TRAIL.map((lag, i) => {
        const d = dot * (1 - i * 0.16);
        const phase = animate ? Animated.modulo(Animated.add(progress, 1 - lag), 1) : progress;
        return <Animated.View key={i} style={[s.dot, {
          left: cx - d / 2, top: cy - d / 2, width: d, height: d, borderRadius: d / 2, backgroundColor: TRAIL_COLORS[i],
          opacity: animate ? 1 - i * 0.2 : i === 0 ? 1 : 0,
          transform: [{ translateX: phase.interpolate({ inputRange: path.input, outputRange: path.xs }) },
            { translateY: phase.interpolate({ inputRange: path.input, outputRange: path.ys }) }],
        }]} />;
      }).reverse()}
    </View>
    {label && <Text style={s.label}>{label}</Text>}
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
      {detail && <Text style={s.label}>{detail}</Text>}
    </View>
    <View style={s.track}>
      <View style={[s.fill, { width: `${pct * 100}%` }]} />
      {pct > 0 && <View style={[s.cap, { left: `${pct * 100}%` }]} />}
    </View>
  </View>;
}

const useSStyles = makeStyles(t => ({
  word: { color: t.color.wordmark, fontWeight: '700', letterSpacing: -0.4 },
  ring: { position: 'absolute', borderColor: t.color.accentBorder },
  dot: { position: 'absolute' },
  label: { color: t.color.muted, fontSize: t.type.caption, lineHeight: 18 },
  progressHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: 8, flexWrap: 'wrap' },
  progressLabel: { color: t.color.text, fontSize: 14, fontWeight: '600' },
  track: { height: 6, borderRadius: 3, backgroundColor: t.color.elevated, overflow: 'visible', justifyContent: 'center' },
  fill: { height: 6, borderRadius: 3, backgroundColor: t.brand.sky },
  cap: { position: 'absolute', width: 10, height: 10, marginLeft: -5, borderRadius: 5, backgroundColor: t.brand.mint, borderWidth: 2, borderColor: t.color.surface },
}));
