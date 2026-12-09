import { Ionicons } from '@expo/vector-icons';
import { useRouter, type Tabs } from 'expo-router';
import { useState, type ComponentProps } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, radius } from '@/theme';
import { CircleButton, Logo, type IconName } from './ui';

type TabBarProps = Parameters<NonNullable<ComponentProps<typeof Tabs>['tabBar']>>[0];

const menuItems: { label: string; sub: string; icon: IconName; color: string; href: string; params?: Record<string, string> }[] = [
  { label: 'Movies', sub: 'Trending & top rated films', icon: 'film-outline', color: colors.accent, href: '/browse', params: { category: 'movie' } },
  { label: 'TV Series', sub: 'Seasons & episode tracking', icon: 'tv-outline', color: colors.teal, href: '/browse', params: { category: 'tv' } },
  { label: 'Anime', sub: 'Sub & dub favourites', icon: 'sparkles-outline', color: colors.purple, href: '/browse', params: { category: 'anime' } },
  { label: 'HLS Studio', sub: 'Your saved streams', icon: 'radio-outline', color: colors.green, href: '/library', params: { section: 'Streams' } },
  { label: 'Backup', sub: 'Import or export your library', icon: 'cloud-upload-outline', color: colors.star, href: '/library', params: { section: 'Backup' } },
];

export function AppHeader() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const [open, setOpen] = useState(false);

  function go(item: typeof menuItems[number]) {
    setOpen(false);
    router.navigate({ pathname: item.href as '/browse', params: item.params });
  }

  return (
    <View style={[s.header, { paddingTop: insets.top }]}>
      <View style={s.headerRow}>
        <CircleButton icon="menu" label="Open menu" onPress={() => setOpen(true)} />
        <Logo />
        <CircleButton
          icon="settings-outline"
          label="Settings"
          onPress={() => router.navigate({ pathname: '/library', params: { section: 'Preferences' } })}
        />
      </View>
      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)} statusBarTranslucent>
        <Pressable accessibilityLabel="Close menu" style={s.backdrop} onPress={() => setOpen(false)}>
          <Pressable style={[s.sheet, { paddingBottom: Math.max(24, insets.bottom) }]} onPress={() => {}}>
            <View style={s.grabber} />
            <View style={s.sheetTop}>
              <Logo />
              <CircleButton icon="close" label="Close menu" size={32} onPress={() => setOpen(false)} />
            </View>
            {menuItems.map((item) => (
              <Pressable
                key={item.label}
                accessibilityRole="button"
                onPress={() => go(item)}
                style={({ pressed }) => [s.menuRow, pressed && { opacity: 0.7 }]}
              >
                <View style={[s.menuIcon, { backgroundColor: `${item.color}26` }]}>
                  <Ionicons name={item.icon} size={20} color={item.color} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={s.menuLabel}>{item.label}</Text>
                  <Text style={s.menuSub}>{item.sub}</Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color={colors.tertiary} />
              </Pressable>
            ))}
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

const tabs: Record<string, { label: string; icon: IconName; active: IconName }> = {
  index: { label: 'Home', icon: 'home-outline', active: 'home' },
  browse: { label: 'Explore', icon: 'film-outline', active: 'film' },
  search: { label: 'Search', icon: 'search-outline', active: 'search' },
  library: { label: 'Library', icon: 'albums-outline', active: 'albums' },
};

export function Dock({ state, emitter, navigateToTab }: TabBarProps) {
  const insets = useSafeAreaInsets();
  return (
    <View accessibilityRole="tablist" style={[s.dock, { paddingBottom: Math.max(6, insets.bottom) }]}>
      <View style={s.dockRow}>
        {state.routes.map((route, index) => {
          const tab = tabs[route.name];
          if (!tab) return null;
          const focused = state.index === index;
          return (
            <Pressable
              key={route.key}
              accessibilityRole="tab"
              accessibilityLabel={tab.label}
              accessibilityState={{ selected: focused }}
              onPress={() => {
                const event = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
                if (!focused && !event.defaultPrevented) navigateToTab(route.key);
              }}
              style={({ pressed }) => [s.tab, pressed && { opacity: 0.7 }]}
            >
              <View style={[s.tabIcon, focused && s.tabIconActive]}>
                <Ionicons name={focused ? tab.active : tab.icon} size={21} color={focused ? colors.white : 'rgba(200, 227, 250, 0.55)'} />
              </View>
              <View style={[s.dot, focused && s.dotActive]} />
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  header: { backgroundColor: 'rgba(5, 11, 20, 0.96)', borderBottomWidth: 1, borderBottomColor: colors.hairline },
  headerRow: { height: 56, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.65)', justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: colors.frosted, borderTopLeftRadius: radius.sheet, borderTopRightRadius: radius.sheet,
    borderWidth: 1, borderColor: colors.hairlineStrong, paddingHorizontal: 20, paddingTop: 12, gap: 8,
  },
  grabber: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.25)', marginBottom: 8 },
  sheetTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 },
  menuRow: {
    flexDirection: 'row', alignItems: 'center', gap: 14, padding: 12, borderRadius: 18,
    backgroundColor: colors.frostedStrong, borderWidth: 1, borderColor: colors.hairline,
  },
  menuIcon: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  menuLabel: { color: colors.text, fontSize: 16, fontWeight: '600' },
  menuSub: { color: colors.tertiary, fontSize: 12.5, marginTop: 1 },
  dock: { backgroundColor: 'rgba(8, 16, 28, 0.97)', borderTopWidth: 1, borderTopColor: colors.hairline },
  dockRow: { flexDirection: 'row', maxWidth: 448, width: '100%', alignSelf: 'center', paddingHorizontal: 12, paddingTop: 4 },
  tab: { flex: 1, alignItems: 'center', gap: 2, paddingVertical: 4 },
  tabIcon: { width: 40, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  tabIconActive: { backgroundColor: 'rgba(125, 211, 252, 0.16)' },
  dot: { width: 4, height: 4, borderRadius: 2, backgroundColor: 'transparent' },
  dotActive: { backgroundColor: colors.white },
});
