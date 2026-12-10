import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { useEffect, useMemo, useRef, type ComponentProps, type ReactNode, useState } from 'react';
import { Animated, Easing, Pressable, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { radius, themed, useTheme } from '@/theme';
import { PressScale } from './motion';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const markImage = require('../../assets/pp-mark.png') as number;

export type IconName = ComponentProps<typeof Ionicons>['name'];

const useStyles = themed((c) => ({
  screen: { flex: 1, backgroundColor: c.bg },
  scrim: { position: 'absolute', left: 0, right: 0 },
  scrimBottom: { bottom: 0, height: '60%' },
  scrimTop: { top: 0, height: 140 },
  circle: {
    alignItems: 'center', justifyContent: 'center', backgroundColor: c.frostedStrong,
    borderWidth: 1, borderColor: c.hairlineStrong,
  },
  circleActive: { backgroundColor: c.primary, borderColor: c.primary },
  pill: {
    flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, minHeight: 38,
    borderRadius: radius.pill, backgroundColor: c.frosted, borderWidth: 1, borderColor: c.hairline,
  },
  pillSelected: { backgroundColor: c.primary, borderColor: c.primary },
  pillText: { color: c.text, fontSize: 13, fontWeight: '600' },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 16 },
  sectionTitle: { color: c.text, fontSize: 19, fontWeight: '600', letterSpacing: -0.4 },
  logo: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  logoMark: { width: 22, height: 22, borderRadius: 11, backgroundColor: c.accent, alignItems: 'center', justifyContent: 'center', paddingLeft: 1 },
  logoText: { color: c.text, fontSize: 19, fontWeight: '700', letterSpacing: -0.5 },
}));
export const useUi = useStyles;

function withAlpha(color: string, alpha: number): string {
  const a = Math.max(0, Math.min(1, alpha)).toFixed(3);
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(color);
  if (hex) {
    const h = hex[1].length === 3 ? hex[1].split('').map((c) => c + c).join('') : hex[1];
    return `rgba(${parseInt(h.slice(0, 2), 16)}, ${parseInt(h.slice(2, 4), 16)}, ${parseInt(h.slice(4, 6), 16)}, ${a})`;
  }
  const rgb = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i.exec(color);
  return rgb ? `rgba(${rgb[1]}, ${rgb[2]}, ${rgb[3]}, ${a})` : color;
}

/**
 * Smooth vertical fade drawn by the GPU as one real linear gradient (no banding). The alpha follows an
 * eased curve with many stops, so the edge melts into the background instead of showing visible steps.
 */
export function Scrim({ from = 'bottom', color, style, steps = 14 }: {
  from?: 'top' | 'bottom';
  color?: string;
  style?: StyleProp<ViewStyle>;
  /** Kept for compatibility; the gradient is continuous. */
  steps?: number;
}) {
  const { colors } = useTheme();
  const s = useStyles();
  const base = color ?? colors.bg;
  void steps;
  const image = useMemo(() => {
    const stops = 12;
    const parts: string[] = [];
    for (let i = 0; i <= stops; i++) {
      const t = i / stops; // 0 = transparent edge, 1 = solid edge
      // smoothstep-like ease so the fade starts and ends gently
      const eased = t * t * (3 - 2 * t);
      parts.push(`${withAlpha(base, Math.pow(eased, 1.15))} ${Math.round(t * 100)}%`);
    }
    const dir = from === 'bottom' ? 'to bottom' : 'to top';
    // For a bottom scrim the solid colour is at the bottom; for a top scrim it is at the top.
    return `linear-gradient(${dir}, ${parts.join(', ')})`;
  }, [base, from]);
  return (
    <View
      pointerEvents="none"
      style={[s.scrim, from === 'bottom' ? s.scrimBottom : s.scrimTop, style, { backgroundImage: image } as ViewStyle]}
    />
  );
}

export function CircleButton({ icon, label, onPress, size = 40, active, color }: {
  icon: IconName;
  label: string;
  onPress: () => void;
  size?: number;
  active?: boolean;
  color?: string;
}) {
  const { colors } = useTheme();
  const s = useStyles();
  return (
    <PressScale
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      hitSlop={6}
      style={[s.circle, { width: size, height: size, borderRadius: size / 2 }, active && s.circleActive]}
    >
      <Ionicons name={icon} size={Math.round(size * 0.48)} color={color ?? (active ? colors.onPrimary : colors.text)} />
    </PressScale>
  );
}

export function Pill({ label, icon, iconColor, selected, onPress, disabled }: {
  label: string;
  icon?: IconName;
  iconColor?: string;
  selected?: boolean;
  onPress: () => void;
  disabled?: boolean;
}) {
  const { colors } = useTheme();
  const s = useStyles();
  const [pressed, setPressed] = useState(false);
  const fg = selected ? colors.onPrimary : colors.text;
  return (
    <PressScale
      accessibilityRole="button"
      accessibilityState={{ selected: !!selected, disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      onPressIn={() => setPressed(true)}
      onPressOut={() => setPressed(false)}
      style={[
        s.pill,
        selected && s.pillSelected,
        // Pressed: a clear accent wash and ring so every tap visibly registers.
        pressed && !disabled && { backgroundColor: selected ? colors.deep : `${colors.accent}33`, borderColor: colors.accent },
        disabled && { opacity: 0.4 },
      ]}
    >
      {icon ? <Ionicons name={icon} size={15} color={selected ? colors.onPrimary : pressed ? colors.accent : iconColor ?? colors.accent} /> : null}
      <Text style={[s.pillText, { color: fg }, pressed && !selected && { color: colors.accent }]}>{label}</Text>
    </PressScale>
  );
}

export function SectionHeader({ title, onPress }: { title: string; onPress?: () => void }) {
  const { colors } = useTheme();
  const s = useStyles();
  return (
    <Pressable accessibilityRole={onPress ? 'link' : 'header'} onPress={onPress} disabled={!onPress} style={s.sectionHeader}>
      <Text accessibilityRole="header" style={s.sectionTitle}>{title}</Text>
      {onPress ? <Ionicons name="chevron-forward" size={20} color={colors.accent} /> : null}
    </Pressable>
  );
}

export function Logo({ size = 1 }: { size?: number }) {
  const { colors } = useTheme();
  const s = useStyles();
  return (
    <View style={[s.logo, { transform: [{ scale: size }] }]} accessibilityRole="header">
      <Image source={markImage} style={{ width: 24, height: 24, borderRadius: 6 }} contentFit="cover" />
      <Text style={s.logoText}>Play<Text style={{ color: colors.accent }}>Pool</Text></Text>
    </View>
  );
}

/** The PlayPool mark floating on the water while pool ripples spread from it, like the web loader. */
export function BrandLoader({ label, size = 64 }: { label?: string; size?: number }) {
  const { colors, motion } = useTheme();
  const ripples = useRef([0, 1, 2].map(() => new Animated.Value(0))).current;
  const float = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!motion.enabled) return;
    const loops = [
      ...ripples.map((v, i) => Animated.loop(Animated.sequence([
        Animated.delay(i * 560),
        Animated.timing(v, { toValue: 1, duration: 1800, easing: Easing.out(Easing.quad), useNativeDriver: true }),
        Animated.delay((2 - i) * 560),
      ]))),
      Animated.loop(Animated.sequence([
        Animated.timing(float, { toValue: 1, duration: 1100, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(float, { toValue: 0, duration: 1100, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      ])),
    ];
    loops.forEach((l) => l.start());
    return () => loops.forEach((l) => l.stop());
  }, [motion.enabled, ripples, float]);

  const stage = size * 2.6;
  return (
    <View accessibilityRole="progressbar" accessibilityLabel={label ?? 'Loading'} style={{ alignItems: 'center', gap: 6 }}>
      <View style={{ width: stage, height: stage, alignItems: 'center', justifyContent: 'center' }}>
        <View style={{ position: 'absolute', width: size * 1.5, height: size * 1.5, borderRadius: size, backgroundColor: colors.accent, opacity: colors.dark ? 0.16 : 0.12 }} />
        {motion.enabled ? ripples.map((v, i) => (
          <Animated.View
            key={i}
            style={{
              position: 'absolute', width: size * 1.1, height: size * 1.1, borderRadius: size * 0.55, borderWidth: 1.5, borderColor: colors.accent,
              opacity: v.interpolate({ inputRange: [0, 0.12, 1], outputRange: [0, 0.55, 0] }),
              transform: [{ scale: v.interpolate({ inputRange: [0, 1], outputRange: [0.9, 2.3] }) }],
            }}
          />
        )) : null}
        <Animated.View style={{ transform: [{ translateY: float.interpolate({ inputRange: [0, 1], outputRange: [2, -3] }) }] }}>
          <Image source={markImage} style={{ width: size, height: size, borderRadius: size * 0.23 }} contentFit="cover" />
        </Animated.View>
      </View>
      {label ? <Text style={{ color: colors.sub, fontSize: 14, fontWeight: '500' }}>{label}</Text> : null}
    </View>
  );
}

/** Three bouncing dots for inline loading states. */
export function Dots() {
  const { colors, motion } = useTheme();
  const values = useRef([0, 1, 2].map(() => new Animated.Value(0.3))).current;
  useEffect(() => {
    if (!motion.enabled) return;
    const loops = values.map((v, i) => Animated.loop(Animated.sequence([
      Animated.delay(i * 160),
      Animated.timing(v, { toValue: 1, duration: 320, useNativeDriver: true }),
      Animated.timing(v, { toValue: 0.3, duration: 320, useNativeDriver: true }),
      Animated.delay(320 - i * 160 + 160),
    ])));
    loops.forEach((l) => l.start());
    return () => loops.forEach((l) => l.stop());
  }, [motion.enabled, values]);
  return (
    <View accessibilityRole="progressbar" accessibilityLabel="Loading" style={{ flexDirection: 'row', gap: 6, height: 14, alignItems: 'center' }}>
      {values.map((v, i) => <Animated.View key={i} style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: colors.accent, opacity: v }} />)}
    </View>
  );
}

export function Screen({ children }: { children: ReactNode }) {
  return <View style={useStyles().screen}>{children}</View>;
}
