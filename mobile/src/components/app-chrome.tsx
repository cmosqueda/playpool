import { Ionicons } from '@expo/vector-icons';
import { useRouter, type Tabs } from 'expo-router';
import { useEffect, useRef, useState, type ComponentProps } from 'react';
import { Animated, Modal, Pressable, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { radius, themed, useTheme } from '@/theme';
import { PressScale } from './motion';
import { CircleButton, Logo, type IconName } from './ui';

type TabBarProps = Parameters<NonNullable<ComponentProps<typeof Tabs>['tabBar']>>[0];

const menuItems: { label: string; sub: string; icon: IconName; tone: 'accent' | 'teal' | 'purple' | 'green' | 'star'; href: string; params?: Record<string, string> }[] = [
  { label: 'Movies', sub: 'Trending & top rated films', icon: 'film-outline', tone: 'accent', href: '/browse', params: { category: 'movie' } },
  { label: 'TV Series', sub: 'Seasons & episode tracking', icon: 'tv-outline', tone: 'teal', href: '/browse', params: { category: 'tv' } },
  { label: 'Anime', sub: 'Sub & dub favourites', icon: 'sparkles-outline', tone: 'purple', href: '/browse', params: { category: 'anime' } },
  { label: 'Settings', sub: 'Display, playback and backup', icon: 'settings-outline', tone: 'star', href: '/settings' },
];

const useStyles = themed((c) => ({
  header: { backgroundColor: c.chrome, borderBottomWidth: 1, borderBottomColor: c.hairline },
  headerRow: { height: 56, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'flex-end', alignItems: 'center' },
  sheet: {
    width: '100%', maxWidth: 560, backgroundColor: c.frosted, borderTopLeftRadius: radius.sheet, borderTopRightRadius: radius.sheet,
    borderWidth: 1, borderColor: c.hairlineStrong, paddingHorizontal: 20, paddingTop: 12, gap: 8,
  },
  grabber: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: c.hairlineStrong, marginBottom: 8 },
  sheetTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 },
  menuRow: {
    flexDirection: 'row', alignItems: 'center', gap: 14, padding: 12, borderRadius: 18,
    backgroundColor: c.frostedStrong, borderWidth: 1, borderColor: c.hairline,
  },
  menuIcon: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  menuLabel: { color: c.text, fontSize: 16, fontWeight: '600' },
  menuSub: { color: c.tertiary, fontSize: 12.5, marginTop: 1 },
  dock: { backgroundColor: 'transparent', paddingHorizontal: 14, paddingTop: 6 },
  dockRow: {
    flexDirection: 'row', maxWidth: 440, width: '100%', alignSelf: 'center', padding: 6, borderRadius: 30,
    backgroundColor: c.dock, borderWidth: 1, borderColor: c.hairlineStrong,
    shadowColor: '#000', shadowOpacity: 0.35, shadowRadius: 18, shadowOffset: { width: 0, height: 8 }, elevation: 12,
  },
  indicator: { position: 'absolute', top: 6, bottom: 6, left: 6, borderRadius: 24, backgroundColor: `${c.accent}2E`, borderWidth: 1, borderColor: `${c.accent}55` },
  tab: { flex: 1, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 6, height: 46 },
  tabLabel: { fontSize: 12.5, fontWeight: '700', letterSpacing: -0.1 },
}));

function Sheet({ open, onClose, children, bottomInset }: { open: boolean; onClose: () => void; children: React.ReactNode; bottomInset: number }) {
  const { motion } = useTheme();
  const s = useStyles();
  const slide = useRef(new Animated.Value(motion.enabled ? 0 : 1)).current;
  useEffect(() => {
    if (open && motion.enabled) {
      slide.setValue(0);
      Animated.spring(slide, { toValue: 1, damping: 20, stiffness: 190, mass: 0.9, useNativeDriver: true }).start();
    }
  }, [open, motion.enabled, slide]);
  return (
    <Modal visible={open} transparent animationType={motion.enabled ? 'fade' : 'none'} onRequestClose={onClose} statusBarTranslucent>
      <Pressable accessibilityLabel="Close menu" style={s.backdrop} onPress={onClose}>
        <Animated.View style={{ width: '100%', alignItems: 'center', transform: [{ translateY: slide.interpolate({ inputRange: [0, 1], outputRange: [320, 0] }) }] }}>
          <Pressable style={[s.sheet, { paddingBottom: Math.max(24, bottomInset) }]} onPress={() => {}}>{children}</Pressable>
        </Animated.View>
      </Pressable>
    </Modal>
  );
}

export function AppHeader() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { colors } = useTheme();
  const s = useStyles();
  const [open, setOpen] = useState(false);
  const tones = { accent: colors.accent, teal: colors.teal, purple: colors.purple, green: colors.green, star: colors.star };

  function go(item: typeof menuItems[number]) {
    setOpen(false);
    router.navigate({ pathname: item.href as '/browse', params: item.params });
  }

  return (
    <View style={[s.header, { paddingTop: insets.top, paddingLeft: insets.left, paddingRight: insets.right }]}>
      <View style={s.headerRow}>
        <CircleButton icon="menu" label="Open menu" onPress={() => setOpen(true)} />
        <Logo />
        <CircleButton icon="settings-outline" label="Settings" onPress={() => router.navigate('/settings')} />
      </View>
      <Sheet open={open} onClose={() => setOpen(false)} bottomInset={insets.bottom}>
        <View style={s.grabber} />
        <View style={s.sheetTop}>
          <Logo />
          <CircleButton icon="close" label="Close menu" size={32} onPress={() => setOpen(false)} />
        </View>
        {menuItems.map((item) => (
          <PressScale key={item.label} accessibilityRole="button" onPress={() => go(item)} style={s.menuRow} scale={0.98}>
            <View style={[s.menuIcon, { backgroundColor: `${tones[item.tone]}26` }]}>
              <Ionicons name={item.icon} size={20} color={tones[item.tone]} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={s.menuLabel}>{item.label}</Text>
              <Text style={s.menuSub}>{item.sub}</Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={colors.tertiary} />
          </PressScale>
        ))}
      </Sheet>
    </View>
  );
}

const tabs: Record<string, { label: string; icon: IconName; active: IconName }> = {
  index: { label: 'Home', icon: 'home-outline', active: 'home' },
  browse: { label: 'Explore', icon: 'film-outline', active: 'film' },
  search: { label: 'Search', icon: 'search-outline', active: 'search' },
  library: { label: 'Library', icon: 'albums-outline', active: 'albums' },
};

function DockTab({ focused, tab, onPress }: { focused: boolean; tab: typeof tabs[string]; onPress: () => void }) {
  const { colors, motion } = useTheme();
  const s = useStyles();
  const value = useRef(new Animated.Value(focused ? 1 : 0)).current;
  useEffect(() => {
    if (!motion.enabled) { value.setValue(focused ? 1 : 0); return; }
    Animated.spring(value, { toValue: focused ? 1 : 0, damping: 15, stiffness: 220, mass: 0.7, useNativeDriver: true }).start();
  }, [focused, motion.enabled, value]);
  return (
    <PressScale accessibilityRole="tab" accessibilityLabel={tab.label} accessibilityState={{ selected: focused }} onPress={onPress} style={s.tab} scale={0.92}>
      <Animated.View style={{ transform: [{ scale: value.interpolate({ inputRange: [0, 1], outputRange: [1, 1.1] }) }, { translateY: value.interpolate({ inputRange: [0, 1], outputRange: [0, -1] }) }] }}>
        <Ionicons name={focused ? tab.active : tab.icon} size={22} color={focused ? colors.accent : colors.tertiary} />
      </Animated.View>
      {focused ? <Text numberOfLines={1} style={[s.tabLabel, { color: colors.accent }]}>{tab.label}</Text> : null}
    </PressScale>
  );
}

export function Dock({ state, emitter, navigateToTab }: TabBarProps) {
  const insets = useSafeAreaInsets();
  const { motion } = useTheme();
  const s = useStyles();
  const visible = state.routes.filter((r) => tabs[r.name]);
  const [rowWidth, setRowWidth] = useState(0);
  const slot = rowWidth > 12 ? (rowWidth - 12) / Math.max(1, visible.length) : 0;
  const position = useRef(new Animated.Value(0)).current;
  const activeIndex = Math.max(0, visible.findIndex((r) => r.key === state.routes[state.index]?.key));
  useEffect(() => {
    if (!slot) return;
    if (!motion.enabled) { position.setValue(activeIndex * slot); return; }
    Animated.spring(position, { toValue: activeIndex * slot, damping: 18, stiffness: 200, mass: 0.8, useNativeDriver: true }).start();
  }, [activeIndex, slot, motion.enabled, position]);
  return (
    <View accessibilityRole="tablist" style={[s.dock, { paddingBottom: Math.max(10, insets.bottom), paddingLeft: Math.max(14, insets.left), paddingRight: Math.max(14, insets.right) }]}>
      <View style={s.dockRow} onLayout={(e) => setRowWidth(e.nativeEvent.layout.width)}>
        {slot ? <Animated.View pointerEvents="none" style={[s.indicator, { width: slot, transform: [{ translateX: position }] }]} /> : null}
        {state.routes.map((route, index) => {
          const tab = tabs[route.name];
          if (!tab) return null;
          const focused = state.index === index;
          return (
            <DockTab
              key={route.key}
              focused={focused}
              tab={tab}
              onPress={() => {
                const event = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
                if (!focused && !event.defaultPrevented) navigateToTab(route.key);
              }}
            />
          );
        })}
      </View>
    </View>
  );
}
