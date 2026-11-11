import { createContext, useCallback, useContext, useEffect, useState, type PropsWithChildren } from 'react';
import { AccessibilityInfo, Animated, AppState, Platform, Pressable, type PressableProps, type StyleProp, type ViewStyle } from 'react-native';
import { useFocusEffect } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { motionSettings } from './ux-model';
import { theme } from './tokens';

const DOT_COLORS = [theme.brand.sky, theme.brand.mist, theme.brand.mint];

const MotionContext = createContext({ reduced: true, active: true });
export function MotionProvider({ children }: PropsWithChildren) {
  // Fail quiet before the accessibility preference is known, including web SSR.
  const [reduced, setReduced] = useState(true);
  const [active, setActive] = useState(AppState.currentState !== 'background');
  useEffect(() => {
    let mounted = true;
    let changed = false;
    const listener = AccessibilityInfo.addEventListener('reduceMotionChanged', value => { changed = true; setReduced(value); });
    void AccessibilityInfo.isReduceMotionEnabled().then(value => { if (mounted && !changed) setReduced(value); }).catch(() => {});
    const app = AppState.addEventListener('change', state => setActive(state === 'active'));
    return () => { mounted = false; listener?.remove(); app.remove(); };
  }, []);
  return <MotionContext.Provider value={{ reduced, active }}>{children}</MotionContext.Provider>;
}
export function useMotion() {
  const { reduced, active } = useContext(MotionContext);
  return { reduced, active, ...motionSettings(reduced, active) };
}
const AnimatedPressable = Animated.createAnimatedComponent(Pressable);
export function MotionPressable({ style, onPressIn, onPressOut, onHoverIn, onHoverOut, disabled, ...props }: PressableProps) {
  const motion = useMotion();
  const [pressed, setPressed] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [scale] = useState(() => new Animated.Value(1));
  const move = (value: number) => {
    scale.stopAnimation();
    Animated.timing(scale, { toValue: value, duration: motion.animate ? 90 : 0,
      useNativeDriver: Platform.OS !== 'web', isInteraction: false }).start();
  };
  useEffect(() => { if (!motion.animate || disabled) scale.setValue(1); return () => scale.stopAnimation(); }, [disabled, motion.animate, scale]);
  return <AnimatedPressable {...props} disabled={disabled}
    onHoverIn={event => { setHovered(true); onHoverIn?.(event); }}
    onHoverOut={event => { setHovered(false); onHoverOut?.(event); }}
    onPressIn={event => { setPressed(true); move(motion.pressedScale); onPressIn?.(event); }}
    onPressOut={event => { setPressed(false); move(1); onPressOut?.(event); }}
    style={[typeof style === 'function' ? style({ pressed: pressed && !disabled, hovered }) : style, { transform: [{ scale }] }]} />;
}
export function Entrance({ children, animate = false, style }: PropsWithChildren<{ animate?: boolean; style?: StyleProp<ViewStyle> }>) {
  const motion = useMotion();
  const [progress] = useState(() => new Animated.Value(animate && motion.animate ? 0 : 1));
  useEffect(() => {
    if (!animate || !motion.animate) { progress.setValue(1); return; }
    progress.setValue(0);
    const animation = Animated.timing(progress, { toValue: 1, duration: motion.duration,
      useNativeDriver: Platform.OS !== 'web', isInteraction: false });
    animation.start();
    return () => animation.stop();
  }, [animate, motion.animate, motion.duration, progress]);
  return <Animated.View style={[style, { opacity: progress, transform: [{ translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [6, 0] }) }] }]}>{children}</Animated.View>;
}
export function ProcessingDots() {
  const { animate } = useMotion();
  const [dots] = useState(() => [new Animated.Value(0), new Animated.Value(0), new Animated.Value(0)]);
  useFocusEffect(useCallback(() => {
    dots.forEach(dot => dot.setValue(0));
    if (!animate) return;
    const animation = Animated.loop(Animated.stagger(130, dots.map(dot => Animated.sequence([
      Animated.timing(dot, { toValue: 1, duration: 260, useNativeDriver: Platform.OS !== 'web', isInteraction: false }),
      Animated.timing(dot, { toValue: 0, duration: 260, useNativeDriver: Platform.OS !== 'web', isInteraction: false }),
      Animated.delay(300),
    ]))));
    animation.start();
    return () => { animation.stop(); dots.forEach(dot => dot.setValue(0)); };
  }, [animate, dots]));
  return <Animated.View accessible={false} style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
    {dots.map((dot, index) => <Animated.View key={index} style={{ width: 6, height: 6, borderRadius: 3,
      backgroundColor: DOT_COLORS[index], opacity: dot.interpolate({ inputRange: [0, 1], outputRange: [0.45, 1] }),
      transform: [{ translateY: dot.interpolate({ inputRange: [0, 1], outputRange: [0, -3] }) }] }} />)}
  </Animated.View>;
}
export function useSuccessFeedback() {
  const { animate } = useMotion();
  return useCallback(() => {
    if (animate && Platform.OS !== 'web' && AppState.currentState === 'active')
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
  }, [animate]);
}
