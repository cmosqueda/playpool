import { Ionicons } from '@expo/vector-icons';
import type { ComponentProps, ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { colors, radius } from '@/theme';

export type IconName = ComponentProps<typeof Ionicons>['name'];

/** Fake vertical gradient made of stacked translucent bands (no native gradient module needed). */
export function Scrim({ from = 'bottom', color = colors.bg, style, steps = 14 }: {
  from?: 'top' | 'bottom';
  color?: string;
  style?: StyleProp<ViewStyle>;
  steps?: number;
}) {
  return (
    <View pointerEvents="none" style={[ui.scrim, from === 'bottom' ? ui.scrimBottom : ui.scrimTop, style]}>
      {Array.from({ length: steps }, (_, i) => {
        const t = (from === 'bottom' ? i : steps - 1 - i) / (steps - 1);
        return <View key={i} style={{ flex: 1, backgroundColor: color, opacity: Math.pow(t, 1.6) }} />;
      })}
    </View>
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
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      hitSlop={6}
      style={({ pressed }) => [
        ui.circle, { width: size, height: size, borderRadius: size / 2 },
        active && ui.circleActive, pressed && ui.pressed,
      ]}
    >
      <Ionicons name={icon} size={Math.round(size * 0.48)} color={color ?? (active ? colors.onWhite : colors.text)} />
    </Pressable>
  );
}

export function Pill({ label, icon, iconColor, selected, onPress }: {
  label: string;
  icon?: IconName;
  iconColor?: string;
  selected?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: !!selected }}
      onPress={onPress}
      style={({ pressed }) => [ui.pill, selected && ui.pillSelected, pressed && ui.pressed]}
    >
      {icon ? <Ionicons name={icon} size={15} color={iconColor ?? colors.accent} /> : null}
      <Text style={[ui.pillText, selected && { color: colors.onWhite }]}>{label}</Text>
    </Pressable>
  );
}

export function SectionHeader({ title, onPress }: { title: string; onPress?: () => void }) {
  return (
    <Pressable
      accessibilityRole={onPress ? 'link' : 'header'}
      onPress={onPress}
      disabled={!onPress}
      style={ui.sectionHeader}
    >
      <Text accessibilityRole="header" style={ui.sectionTitle}>{title}</Text>
      {onPress ? <Ionicons name="chevron-forward" size={20} color={colors.accent} /> : null}
    </Pressable>
  );
}

export function Logo() {
  return (
    <View style={ui.logo} accessibilityRole="header">
      <View style={ui.logoMark}><Ionicons name="play" size={11} color={colors.onWhite} /></View>
      <Text style={ui.logoText}>Play<Text style={{ color: colors.accent }}>Pool</Text></Text>
    </View>
  );
}

export function Screen({ children }: { children: ReactNode }) {
  return <View style={ui.screen}>{children}</View>;
}

export const ui = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  scrim: { position: 'absolute', left: 0, right: 0 },
  scrimBottom: { bottom: 0, height: '60%' },
  scrimTop: { top: 0, height: 140 },
  circle: {
    alignItems: 'center', justifyContent: 'center', backgroundColor: colors.frostedStrong,
    borderWidth: 1, borderColor: colors.hairlineStrong,
  },
  circleActive: { backgroundColor: colors.white, borderColor: colors.white },
  pressed: { opacity: 0.7, transform: [{ scale: 0.97 }] },
  pill: {
    flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, minHeight: 38,
    borderRadius: radius.pill, backgroundColor: colors.frosted, borderWidth: 1, borderColor: colors.hairline,
  },
  pillSelected: { backgroundColor: colors.white, borderColor: colors.white },
  pillText: { color: colors.text, fontSize: 13, fontWeight: '600' },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 16 },
  sectionTitle: { color: colors.text, fontSize: 19, fontWeight: '600', letterSpacing: -0.4 },
  logo: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  logoMark: {
    width: 22, height: 22, borderRadius: 11, backgroundColor: colors.accent,
    alignItems: 'center', justifyContent: 'center', paddingLeft: 1,
  },
  logoText: { color: colors.text, fontSize: 19, fontWeight: '700', letterSpacing: -0.5 },
});
