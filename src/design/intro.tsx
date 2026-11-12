// Opening animation, shown once per app launch on top of the native splash (expo-splash-screen).
// Its first frame is identical to the splash (navy, the mark centred at 200 px wide), so hiding
// the native splash under it causes no flash. Then the infinity ribbon draws itself, resolves
// into the logo, and the "MediLoop" wordmark fades in. Total 1.75 s. A tap anywhere or the Skip
// button ends it at once. Sign-in is never blocked: the app mounts and loads underneath.
// Reduce Motion (or a screen reader): the static logo for ~300 ms, no movement.
// Native only: the web has no native splash, and every full page reload would replay it.
import { useCallback, useEffect, useState } from 'react';
import { AccessibilityInfo, Image, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { Easing, cancelAnimation, useAnimatedProps, useAnimatedStyle, useSharedValue, withDelay, withSequence, withTiming } from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as SplashScreen from 'expo-splash-screen';
import { brand } from './tokens';
import { RibbonGradient, useSvgId } from './loop';
import { loopGeometry } from './loop-path';
import { tr } from '@/i18n';

const markSource = require('../../assets/images/mediloop-mark.png');
// Must match app.json → expo-splash-screen: imageWidth 200 on #13294B.
export const INTRO_MARK_WIDTH = 200;
const MARK_HEIGHT = Math.round(INTRO_MARK_WIDTH * 174 / 360);
export const INTRO_TOTAL_MS = 1750;
export const INTRO_STATIC_MS = 300;
const STROKE = 17;
const AnimatedPath = Animated.createAnimatedComponent(Path);

let shownThisLaunch = false;
/** For tests and hot reload only. */
export function resetIntroForTests() { shownThisLaunch = false; }

function hideSplash() { SplashScreen.hideAsync().catch(() => {}); }

export function OpeningIntro() {
  return Platform.OS === 'web' ? null : <IntroAnimation />;
}

/** The animation itself (exported for the design preview). Shows at most once per launch. */
export function IntroAnimation({ onDone }: { onDone?: () => void }) {
  const [visible, setVisible] = useState(() => !shownThisLaunch);
  const [mode, setMode] = useState<'pending' | 'animate' | 'static'>('pending');
  const insets = useSafeAreaInsets();
  const gradient = useSvgId('intro');
  const [geo] = useState(() => loopGeometry(INTRO_MARK_WIDTH, 0.42, STROKE / 2 + 2));
  const draw = useSharedValue(0), ghost = useSharedValue(1), stroke = useSharedValue(1), word = useSharedValue(0), fade = useSharedValue(1);

  const finish = useCallback(() => {
    for (const v of [draw, ghost, stroke, word, fade]) cancelAnimation(v);
    hideSplash();
    setVisible(false);
    onDone?.();
  }, [draw, ghost, stroke, word, fade, onDone]);

  useEffect(() => {
    if (!visible) { hideSplash(); return; }
    shownThisLaunch = true;
    let alive = true;
    // The preference is read before anything moves; meanwhile the frame equals the splash.
    const timeout = new Promise<boolean>(resolve => setTimeout(() => resolve(true), 250));
    Promise.race([
      Promise.all([AccessibilityInfo.isReduceMotionEnabled(),
        // react-native-web always reports a screen reader, so only trust it on native.
        Platform.OS === 'web' ? false : AccessibilityInfo.isScreenReaderEnabled()]).then(([r, sr]) => r || sr),
      timeout,
    ]).catch(() => true).then(still => { if (alive) setMode(still ? 'static' : 'animate'); });
    // Safety net: never leave the native splash up, whatever happens.
    const safety = setTimeout(hideSplash, 2500);
    return () => { alive = false; clearTimeout(safety); };
  }, [visible]);

  useEffect(() => {
    if (mode === 'pending') return;
    if (mode === 'static') {
      word.set(1);
      const id = setTimeout(finish, INTRO_STATIC_MS);
      return () => clearTimeout(id);
    }
    const ease = Easing.bezier(0.65, 0, 0.35, 1);
    ghost.set(withSequence(withTiming(0.1, { duration: 220 }), withDelay(680, withTiming(1, { duration: 250 }))));
    draw.set(withTiming(1, { duration: 950, easing: ease }));
    stroke.set(withDelay(900, withTiming(0, { duration: 250 })));
    word.set(withDelay(1000, withTiming(1, { duration: 350, easing: Easing.out(Easing.cubic) })));
    fade.set(withDelay(1500, withTiming(0, { duration: 250 })));
    const id = setTimeout(finish, INTRO_TOTAL_MS);
    return () => clearTimeout(id);
  }, [mode, finish, draw, ghost, stroke, word, fade]);

  const overlayStyle = useAnimatedStyle(() => ({ opacity: fade.value }));
  const markStyle = useAnimatedStyle(() => ({ opacity: ghost.value }));
  const wordStyle = useAnimatedStyle(() => ({ opacity: word.value, transform: [{ translateY: (1 - word.value) * 8 }] }));
  const pathProps = useAnimatedProps(() => ({ strokeDashoffset: geo.length * (1 - draw.value), strokeOpacity: stroke.value }));

  if (!visible) return null;
  return <Animated.View style={[StyleSheet.absoluteFill, s.overlay, overlayStyle]} onLayout={hideSplash}
    accessibilityViewIsModal accessibilityLabel="MediLoop">
    <Pressable style={StyleSheet.absoluteFill} onPress={finish} accessibilityRole="button"
      accessibilityLabel={tr('Skip opening animation')} accessibilityHint={tr('Opens MediLoop')} />
    <View pointerEvents="none" style={s.center}>
      <View style={s.markBox}>
        <Animated.View style={[StyleSheet.absoluteFill, markStyle]}>
          <Image source={markSource} style={s.mark} resizeMode="contain" />
        </Animated.View>
        {mode === 'animate' && <Svg width={INTRO_MARK_WIDTH} height={MARK_HEIGHT} viewBox={`0 0 ${geo.width} ${geo.height}`} style={StyleSheet.absoluteFill}>
          <RibbonGradient id={gradient} />
          <AnimatedPath d={geo.d} fill="none" stroke={`url(#${gradient})`} strokeWidth={STROKE} strokeLinecap="round" strokeLinejoin="round"
            strokeDasharray={[geo.length, geo.length]} animatedProps={pathProps} />
        </Svg>}
      </View>
      <Animated.View style={[s.wordWrap, wordStyle]}>
        <Text style={s.word}>Medi<Text style={{ color: brand.loopInkDark }}>Loop</Text></Text>
      </Animated.View>
    </View>
    <Pressable onPress={finish} accessibilityRole="button" accessibilityLabel={tr('Skip')}
      hitSlop={12} style={({ pressed }) => [s.skip, { top: insets.top + 12 }, pressed && { opacity: 0.6 }]}>
      <Text style={s.skipText}>{tr('Skip')}</Text>
    </Pressable>
  </Animated.View>;
}

const s = StyleSheet.create({
  // Fixed brand colours on purpose: the intro continues the native splash, in either theme.
  overlay: { backgroundColor: brand.navy, zIndex: 1000, elevation: 1000 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  // The wordmark sits below without moving the mark from the splash position.
  markBox: { width: INTRO_MARK_WIDTH, height: MARK_HEIGHT },
  mark: { width: INTRO_MARK_WIDTH, height: MARK_HEIGHT },
  wordWrap: { position: 'absolute', top: '50%', marginTop: MARK_HEIGHT / 2 + 18 },
  word: { color: '#FFFFFF', fontSize: 30, fontWeight: '700', letterSpacing: -0.5 },
  skip: { position: 'absolute', end: 20, minHeight: 44, minWidth: 64, paddingHorizontal: 16, borderRadius: 22,
    alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.12)' },
  skipText: { color: '#FFFFFF', fontSize: 15, fontWeight: '600' },
});
