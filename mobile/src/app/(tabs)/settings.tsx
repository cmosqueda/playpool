import { Ionicons } from '@expo/vector-icons';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { ScrollView, Switch, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BackupPanel } from '@/components/backup-panel';
import { StoragePanel } from '@/components/storage-panel';
import { PressScale, Reveal } from '@/components/motion';
import { toast } from '@/components/toast';
import { Dots, Pill, useUi, type IconName } from '@/components/ui';
import { fetchProviderStatus } from '@/lib/api';
import { useLibrary } from '@/db/connection';
import {
  qualityOptions, radius, themeOptions, themed, useTheme, type RenderQuality, type ThemeId,
} from '@/theme';

const useStyles = themed((c) => ({
  content: { padding: 16, paddingBottom: 40, gap: 24, width: '100%', maxWidth: 680, alignSelf: 'center' },
  title: { color: c.text, fontSize: 30, fontWeight: '700', letterSpacing: -0.8 },
  group: { gap: 10 },
  groupHead: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 4 },
  groupTitle: { color: c.text, fontSize: 13, fontWeight: '700', letterSpacing: 1, textTransform: 'uppercase', opacity: 0.7 },
  card: { backgroundColor: c.frosted, borderRadius: radius.card, borderWidth: 1, borderColor: c.hairline, overflow: 'hidden' },
  divider: { height: 1, backgroundColor: c.hairline, marginLeft: 16 },
  option: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 14, minHeight: 56 },
  optionLabel: { color: c.text, fontSize: 16, fontWeight: '600' },
  optionHint: { color: c.tertiary, fontSize: 13, marginTop: 1 },
  radio: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: c.hairlineStrong, alignItems: 'center', justifyContent: 'center' },
  radioOn: { borderColor: c.accent, backgroundColor: c.accent },
  swatches: { flexDirection: 'row', gap: 10 },
  swatch: { flex: 1, borderRadius: radius.card, borderWidth: 2, borderColor: c.hairline, padding: 10, gap: 8, backgroundColor: c.frosted },
  swatchOn: { borderColor: c.accent },
  swatchPreview: { height: 56, borderRadius: 10, overflow: 'hidden', flexDirection: 'row', borderWidth: 1, borderColor: c.hairline },
  swatchLabel: { color: c.text, fontSize: 13.5, fontWeight: '600' },
  swatchHint: { color: c.tertiary, fontSize: 11.5 },
  segmented: { flexDirection: 'row', backgroundColor: c.frostedStrong, borderRadius: 12, padding: 3, gap: 3 },
  segment: { paddingVertical: 8, paddingHorizontal: 18, borderRadius: 10 },
  segmentOn: { backgroundColor: c.primary },
  segmentText: { color: c.text, fontSize: 14, fontWeight: '600' },
  segmentTextOn: { color: c.onPrimary },
  backupBody: { gap: 12 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  statusRight: { alignItems: 'flex-end' },
  statusText: { fontSize: 13, fontWeight: '700' },
  headRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  note: { color: c.tertiary, fontSize: 12.5, paddingHorizontal: 4 },
}));

function Group({ icon, title, children, index }: { icon: IconName; title: string; children: React.ReactNode; index: number }) {
  const { colors } = useTheme();
  const s = useStyles();
  return (
    <Reveal index={index} style={s.group}>
      <View style={s.groupHead}>
        <Ionicons name={icon} size={15} color={colors.accent} />
        <Text accessibilityRole="header" style={s.groupTitle}>{title}</Text>
      </View>
      {children}
    </Reveal>
  );
}

export default function SettingsScreen() {
  const library = useLibrary();
  const ui = useUi();
  const s = useStyles();
  const { colors, themeId, quality, setTheme, setQuality } = useTheme();
  const [prefs, setPrefs] = useState(() => library.getPreferences());
  const [checking, setChecking] = useState(false);
  const status = useQuery({
    queryKey: ['playback', 'provider-status'],
    queryFn: ({ signal }) => fetchProviderStatus(false, signal),
    staleTime: 60_000,
    retry: 0,
  });
  async function recheck() {
    setChecking(true);
    try {
      const fresh = await fetchProviderStatus(true);
      const online = fresh.providers.filter((p) => p.status === 'online').length;
      toast.info('Providers checked', `${online} of ${fresh.providers.length} reachable`);
      await status.refetch();
    } catch (error) {
      toast.error('Could not check providers', error instanceof Error ? error.message : undefined);
    } finally {
      setChecking(false);
    }
  }
  const tone = { online: colors.green, degraded: colors.star, offline: colors.red } as const;

  function chooseTheme(id: ThemeId) {
    if (id === themeId) return;
    setTheme(id);
    toast.success('Theme updated', themeOptions.find((o) => o.id === id)?.label);
  }
  function chooseQuality(id: RenderQuality) {
    if (id === quality) return;
    setQuality(id);
    toast.success('Rendering updated', qualityOptions.find((o) => o.id === id)?.label);
  }
  function savePrefs(patch: Partial<typeof prefs>) {
    try {
      library.savePreferences(patch);
      setPrefs(library.getPreferences());
    } catch (error) {
      toast.error('Could not save preference', error instanceof Error ? error.message : undefined);
    }
  }

  return (
    <SafeAreaView style={ui.screen} edges={['left', 'right']}>
      <ScrollView contentContainerStyle={s.content}>
        <Text accessibilityRole="header" style={s.title}>Settings</Text>

        <Group icon="color-palette-outline" title="Display" index={0}>
          <View style={s.card}>
            {qualityOptions.map((option, i) => (
              <View key={option.id}>
                {i > 0 ? <View style={s.divider} /> : null}
                <PressScale
                  accessibilityRole="radio"
                  accessibilityState={{ selected: quality === option.id }}
                  onPress={() => chooseQuality(option.id)}
                  style={s.option}
                  scale={0.985}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={s.optionLabel}>{option.label}</Text>
                    <Text style={s.optionHint}>{option.hint}</Text>
                  </View>
                  <View style={[s.radio, quality === option.id && s.radioOn]}>
                    {quality === option.id ? <Ionicons name="checkmark" size={14} color={colors.onPrimary} /> : null}
                  </View>
                </PressScale>
              </View>
            ))}
          </View>
          <View style={s.swatches} accessibilityRole="radiogroup" accessibilityLabel="Theme">
            {themeOptions.map((option) => (
              <PressScale
                key={option.id}
                accessibilityRole="radio"
                accessibilityLabel={option.label}
                accessibilityState={{ selected: themeId === option.id }}
                onPress={() => chooseTheme(option.id)}
                style={[s.swatch, themeId === option.id && s.swatchOn]}
                scale={0.96}
              >
                <View style={s.swatchPreview}>
                  {option.swatch.map((color) => <View key={color} style={{ flex: 1, backgroundColor: color }} />)}
                </View>
                <View>
                  <Text numberOfLines={1} style={s.swatchLabel}>{option.label}</Text>
                  <Text numberOfLines={1} style={s.swatchHint}>{option.hint}</Text>
                </View>
              </PressScale>
            ))}
          </View>
        </Group>

        <Group icon="play-circle-outline" title="Playback" index={1}>
          <View style={s.card}>
            <View style={s.option}>
              <View style={{ flex: 1 }}>
                <Text style={s.optionLabel}>Preferred anime audio</Text>
                <Text style={s.optionHint}>Used when a title has both sub and dub</Text>
              </View>
              <View style={s.segmented} accessibilityRole="radiogroup">
                {(['sub', 'dub'] as const).map((audio) => (
                  <PressScale
                    key={audio}
                    accessibilityRole="radio"
                    accessibilityState={{ selected: prefs.preferredAudio === audio }}
                    onPress={() => savePrefs({ preferredAudio: audio })}
                    style={[s.segment, prefs.preferredAudio === audio && s.segmentOn]}
                  >
                    <Text style={[s.segmentText, prefs.preferredAudio === audio && s.segmentTextOn]}>{audio === 'sub' ? 'Sub' : 'Dub'}</Text>
                  </PressScale>
                ))}
              </View>
            </View>
            <View style={s.divider} />
            <View style={s.option}>
              <View style={{ flex: 1 }}>
                <Text style={s.optionLabel}>Play next episode automatically</Text>
                <Text style={s.optionHint}>Continue to the next episode when one ends</Text>
              </View>
              <Switch
                accessibilityLabel="Play next episode automatically"
                value={prefs.autoNextEpisode}
                onValueChange={(value) => savePrefs({ autoNextEpisode: value })}
                trackColor={{ true: colors.accent, false: colors.hairlineStrong }}
                thumbColor={colors.dark ? '#ffffff' : '#f4f4f6'}
              />
            </View>
          </View>
        </Group>

        <Group icon="pulse-outline" title="Provider status" index={2}>
          <View style={s.headRow}>
            <Text style={s.note}>
              {status.data ? `Checked ${new Date(status.data.checkedAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}` : 'Whether each playback server can be reached'}
            </Text>
            <Pill label={checking ? 'Checking…' : 'Check now'} icon="refresh" onPress={() => { if (!checking) void recheck(); }} />
          </View>
          <View style={s.card}>
            {status.isLoading ? <View style={[s.option, { justifyContent: 'center' }]}><Dots /></View> : null}
            {status.isError ? (
              <View style={s.option}><Text style={[s.optionHint, { flex: 1 }]}>Couldn’t reach the PlayPool API to check providers. {status.error.message}</Text></View>
            ) : null}
            {status.data?.providers.map((p, i) => (
              <View key={p.id}>
                {i > 0 ? <View style={s.divider} /> : null}
                <View style={s.option}>
                  <View style={[s.dot, { backgroundColor: tone[p.status] }]} />
                  <View style={{ flex: 1 }}>
                    <Text style={s.optionLabel}>{p.name}</Text>
                    <Text style={s.optionHint}>{p.domain}</Text>
                  </View>
                  <View style={s.statusRight}>
                    <Text style={[s.statusText, { color: tone[p.status] }]}>{p.status === 'online' ? 'Online' : p.status === 'degraded' ? 'Slow' : 'Offline'}</Text>
                    {p.latencyMs !== null ? <Text style={s.optionHint}>{p.latencyMs} ms</Text> : null}
                  </View>
                </View>
              </View>
            ))}
          </View>
        </Group>

        <Group icon="cloud-upload-outline" title="Backup" index={3}>
          <View style={s.backupBody}>
            <BackupPanel library={library} onImported={() => setPrefs(library.getPreferences())} />
          </View>
        </Group>

        <Group icon="folder-open-outline" title="Storage" index={4}>
          <StoragePanel library={library} />
        </Group>
      </ScrollView>
    </SafeAreaView>
  );
}
