import { useEffect, useRef, useState } from 'react';
import { Animated, Easing, StyleSheet, Text, View } from 'react-native';
import { useTheme } from '@/theme';
import { BrandLoader } from './ui';

const MIN_VISIBLE_MS = 1100;

/** Animated launch screen shown until fonts and the local database are ready. */
export function SplashOverlay({ ready }: { ready: boolean }) {
  const { colors, motion } = useTheme();
  const opacity = useRef(new Animated.Value(1)).current;
  const intro = useRef(new Animated.Value(motion.enabled ? 0 : 1)).current;
  const exit = useRef(new Animated.Value(0)).current;
  const shownAt = useRef(Date.now());
  const [gone, setGone] = useState(false);

  useEffect(() => {
    if (!motion.enabled) return;
    Animated.timing(intro, { toValue: 1, duration: 650, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  }, [motion.enabled, intro]);

  useEffect(() => {
    if (!ready) return;
    const wait = Math.max(0, MIN_VISIBLE_MS - (Date.now() - shownAt.current));
    const timer = setTimeout(() => {
      if (!motion.enabled) { setGone(true); return; }
      Animated.parallel([
        Animated.timing(opacity, { toValue: 0, duration: 450, easing: Easing.in(Easing.quad), useNativeDriver: true }),
        Animated.timing(exit, { toValue: 1, duration: 450, easing: Easing.in(Easing.cubic), useNativeDriver: true }),
      ]).start(() => setGone(true));
    }, wait);
    return () => clearTimeout(timer);
  }, [ready, motion.enabled, opacity, exit]);

  if (gone) return null;
  return (
    <Animated.View
      accessibilityLabel="Opening PlayPool"
      style={[StyleSheet.absoluteFill, { backgroundColor: colors.bg, opacity, alignItems: 'center', justifyContent: 'center', zIndex: 100 }]}
    >
      <Animated.View style={{ opacity: intro, transform: [{ scale: Animated.multiply(intro.interpolate({ inputRange: [0, 1], outputRange: [0.8, 1] }), exit.interpolate({ inputRange: [0, 1], outputRange: [1, 1.35] })) }] }}>
        <BrandLoader size={64} />
      </Animated.View>
      <Animated.View style={{ position: 'absolute', bottom: 64, opacity: intro, transform: [{ translateY: intro.interpolate({ inputRange: [0, 1], outputRange: [14, 0] }) }] }}>
        <Text style={{ color: colors.text, fontSize: 22, fontWeight: '700', letterSpacing: -0.5 }}>
          Play<Text style={{ color: colors.accent }}>Pool</Text>
        </Text>
      </Animated.View>
    </Animated.View>
  );
}
