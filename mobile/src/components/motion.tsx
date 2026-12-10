import { useEffect, useRef, type ReactNode } from 'react';
import { Animated, Easing, Pressable, type PressableProps, type StyleProp, type ViewStyle } from 'react-native';
import { useTheme } from '@/theme';

/** Fades and lifts content in. Respects the rendering quality (no motion in Performance). */
export function Reveal({ children, index = 0, style }: { children: ReactNode; index?: number; style?: StyleProp<ViewStyle> }) {
  const { motion } = useTheme();
  const value = useRef(new Animated.Value(motion.enabled ? 0 : 1)).current;
  useEffect(() => {
    if (!motion.enabled) return;
    const delay = Math.min(index, 8) * motion.stagger;
    const animation = motion.spring
      ? Animated.spring(value, { toValue: 1, delay, damping: 18, stiffness: 140, mass: 0.9, useNativeDriver: true })
      : Animated.timing(value, { toValue: 1, delay, duration: motion.duration, easing: Easing.out(Easing.cubic), useNativeDriver: true });
    animation.start();
    return () => animation.stop();
  }, [index, motion, value]);
  if (!motion.enabled) return <Animated.View style={style}>{children}</Animated.View>;
  return (
    <Animated.View style={[style, { opacity: value, transform: [{ translateY: value.interpolate({ inputRange: [0, 1], outputRange: [18, 0] }) }] }]}>
      {children}
    </Animated.View>
  );
}

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

/** Pressable with a springy press-down scale. */
export function PressScale({ style, scale = 0.96, children, ...props }: Omit<PressableProps, 'style' | 'children'> & {
  style?: StyleProp<ViewStyle>; scale?: number; children?: ReactNode;
}) {
  const { motion } = useTheme();
  const value = useRef(new Animated.Value(1)).current;
  const to = (target: number) => {
    if (!motion.enabled) return;
    Animated.spring(value, { toValue: target, damping: 14, stiffness: 320, mass: 0.6, useNativeDriver: true }).start();
  };
  return (
    <AnimatedPressable
      {...props}
      onPressIn={(e) => { to(scale); props.onPressIn?.(e); }}
      onPressOut={(e) => { to(1); props.onPressOut?.(e); }}
      style={[style, { transform: [{ scale: value }] }]}
    >
      {children}
    </AnimatedPressable>
  );
}

/** Opacity-pulsing placeholder block. */
export function Skeleton({ style }: { style?: StyleProp<ViewStyle> }) {
  const { colors, motion } = useTheme();
  const value = useRef(new Animated.Value(0.45)).current;
  useEffect(() => {
    if (!motion.enabled) return;
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(value, { toValue: 1, duration: 800, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      Animated.timing(value, { toValue: 0.45, duration: 800, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [motion.enabled, value]);
  return <Animated.View style={[{ backgroundColor: colors.surface, borderRadius: 16, opacity: motion.enabled ? value : 0.7 }, style]} />;
}
