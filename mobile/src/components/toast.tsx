import { Ionicons } from '@expo/vector-icons';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Animated, Easing, Pressable, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { themed, useTheme } from '@/theme';
import type { IconName } from './ui';

type Kind = 'success' | 'info' | 'warning' | 'error';
type ToastItem = { id: number; kind: Kind; title: string; message?: string };

const listeners = new Set<(item: ToastItem) => void>();
let nextId = 1;
const emit = (kind: Kind, title: string, message?: string) => {
  const item = { id: nextId++, kind, title, message };
  listeners.forEach((listener) => listener(item));
};

/** Imperative toast API, usable from anywhere (like the web app's toast helper). */
export const toast = {
  success: (title: string, message?: string) => emit('success', title, message),
  info: (title: string, message?: string) => emit('info', title, message),
  warning: (title: string, message?: string) => emit('warning', title, message),
  error: (title: string, message?: string) => emit('error', title, message),
};

const icons: Record<Kind, IconName> = {
  success: 'checkmark-circle', info: 'information-circle', warning: 'alert-circle', error: 'close-circle',
};
const useStyles = themed((c) => ({
  wrap: { position: 'absolute', left: 0, right: 0, alignItems: 'center', gap: 8, paddingHorizontal: 16 },
  toast: {
    flexDirection: 'row', alignItems: 'center', gap: 12, width: '100%', maxWidth: 460, padding: 14, borderRadius: 18,
    backgroundColor: c.frostedStrong, borderWidth: 1, borderColor: c.hairlineStrong,
    shadowColor: '#000', shadowOpacity: 0.3, shadowRadius: 16, shadowOffset: { width: 0, height: 8 }, elevation: 8,
  },
  title: { color: c.text, fontSize: 14.5, fontWeight: '600' },
  message: { color: c.sub, fontSize: 13, marginTop: 1 },
}));

function ToastCard({ item, onDone }: { item: ToastItem; onDone: (id: number) => void }) {
  const { colors, motion } = useTheme();
  const s = useStyles();
  const progress = useRef(new Animated.Value(motion.enabled ? 0 : 1)).current;
  const tint = { success: colors.green, info: colors.accent, warning: colors.star, error: colors.red }[item.kind];

  const dismiss = useCallback(() => {
    if (!motion.enabled) { onDone(item.id); return; }
    Animated.timing(progress, { toValue: 0, duration: 180, easing: Easing.in(Easing.cubic), useNativeDriver: true })
      .start(() => onDone(item.id));
  }, [item.id, motion.enabled, onDone, progress]);

  useEffect(() => {
    if (motion.enabled) {
      Animated.spring(progress, { toValue: 1, damping: 16, stiffness: 190, mass: 0.8, useNativeDriver: true }).start();
    }
    const timer = setTimeout(dismiss, item.kind === 'error' ? 5200 : 3200);
    return () => clearTimeout(timer);
  }, [dismiss, item.kind, motion.enabled, progress]);

  return (
    <Animated.View style={{
      width: '100%', alignItems: 'center', opacity: progress,
      transform: [{ translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [-24, 0] }) }, { scale: progress.interpolate({ inputRange: [0, 1], outputRange: [0.96, 1] }) }],
    }}>
      <Pressable accessibilityRole="alert" accessibilityLiveRegion="polite" onPress={dismiss} style={s.toast}>
        <Ionicons name={icons[item.kind]} size={24} color={tint} />
        <View style={{ flex: 1 }}>
          <Text numberOfLines={2} style={s.title}>{item.title}</Text>
          {item.message ? <Text numberOfLines={3} style={s.message}>{item.message}</Text> : null}
        </View>
      </Pressable>
    </Animated.View>
  );
}

export function ToastViewport() {
  const insets = useSafeAreaInsets();
  const s = useStyles();
  const [items, setItems] = useState<ToastItem[]>([]);

  useEffect(() => {
    const listener = (item: ToastItem) => setItems((prev) => [...prev.slice(-2), item]);
    listeners.add(listener);
    return () => { listeners.delete(listener); };
  }, []);

  const remove = useCallback((id: number) => setItems((prev) => prev.filter((item) => item.id !== id)), []);
  if (items.length === 0) return null;
  return (
    <View pointerEvents="box-none" style={[s.wrap, { top: insets.top + 8 }]}>
      {items.map((item) => <ToastCard key={item.id} item={item} onDone={remove} />)}
    </View>
  );
}
