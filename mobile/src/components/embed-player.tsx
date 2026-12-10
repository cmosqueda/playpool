import { useQuery, useQueryClient } from '@tanstack/react-query';
import Storage from 'expo-sqlite/kv-store';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Platform, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import type { WebViewMessageEvent } from 'react-native-webview';
import type { AudioTrack, EmbedProviderId, MediaDetail, MediaType } from '@shared/types';
import { fetchProviders } from '@/lib/api';
import { mediaQuery, useCatalogOnline } from '@/lib/catalog-queries';
import { formatTime, useProgress, type ProgressStore } from '@/lib/use-progress';
import { themed } from '@/theme';
import { Action, useLibraryStyles } from './library-ui';
import { AD_SHIELD_SCRIPT } from '@/lib/ad-shield';
import { useSubtitles } from '@/lib/use-subtitles';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CircleButton } from './ui';
import { ServerSheet } from './server-sheet';
import { SubtitleOverlay } from './subtitle-overlay';
import { SubtitleSheet } from './subtitle-sheet';
import { toast } from './toast';
import { Pill, BrandLoader } from './ui';

/** Resolved lazily: a development build made before react-native-webview was added has no native module. */
function loadWebView(): typeof import('react-native-webview').WebView | null {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return (require('react-native-webview') as typeof import('react-native-webview')).WebView;
  } catch {
    return null;
  }
}

/** Providers whose embed URL accepts ?startAt=<seconds> (same list as the web player). */
const START_AT_PROVIDERS = new Set<EmbedProviderId>(['vidlink', 'vidlink_anime', 'vidfast', 'vidcore']);
const PROVIDER_KEY = 'playpool:provider';
const LOAD_TIMEOUT_MS = 25_000;
const MIN_RESUME_SECONDS = 20;
const SPEEDS = [1, 1.25, 1.5, 2, 0.75];
/** The default Android WebView user agent contains "wv", which some providers refuse to serve. */
const USER_AGENT = Platform.OS === 'android'
  ? 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36'
  : undefined;

function withPlaybackOptions(id: EmbedProviderId, url: string, seconds: number): string {
  if (!START_AT_PROVIDERS.has(id)) return url;
  try {
    const u = new URL(url);
    if (seconds > 0) u.searchParams.set('startAt', String(seconds));
    u.searchParams.set(id === 'vidlink' || id === 'vidlink_anime' ? 'autoplay' : 'autoPlay', 'true');
    return u.toString();
  } catch {
    return url;
  }
}

/** Last two host labels, so provider pages may move between their own subdomains. */
const site = (host: string) => host.split('.').slice(-2).join('.');

function bridgeScript(startAt: number, seekInPage: boolean) {
  return `${AD_SHIELD_SCRIPT}
(function(){
    var START = ${seekInPage ? startAt : 0}, seeked = START <= 0, wanted = 1;
    function post(o){ try { window.ReactNativeWebView.postMessage(JSON.stringify(o)); } catch (e) {} }
    function video(){ return document.querySelector('video'); }
    function setRate(r){ wanted = r; var v = video(); if (v && v.playbackRate !== r) { try { v.playbackRate = r; } catch (e) {} } }
    // Press-and-hold in many providers means "2x while held"; releasing must always restore our speed.
    function restore(){ setTimeout(function(){ var v = video(); if (v && v.playbackRate !== wanted) { try { v.playbackRate = wanted; } catch (e) {} } }, 60); }
    ['touchend','touchcancel','pointerup','pointercancel','mouseup'].forEach(function(n){ window.addEventListener(n, restore, true); });
    window.addEventListener('contextmenu', function(e){ e.preventDefault(); }, true);
    function frames(m){ var f = document.querySelectorAll('iframe'); for (var i = 0; i < f.length; i++) { try { f[i].contentWindow.postMessage(m, '*'); } catch (e) {} } }
    function exec(cmd, arg){
      var v = video(); if (!v) return false;
      try {
        if (cmd === 'toggle') { if (v.paused) { var pr = v.play(); if (pr && pr.catch) pr.catch(function(){}); } else v.pause(); }
        else if (cmd === 'seek') v.currentTime = Math.max(0, v.currentTime + arg);
        else if (cmd === 'mute') v.muted = !v.muted;
      } catch (e) {}
      return true;
    }
    window.addEventListener('message', function(ev){
      var d = ev.data;
      if (typeof d === 'string') { try { d = JSON.parse(d); } catch (e) { return; } }
      if (!d || typeof d !== 'object') return;
      if (d.__pp === 'rate') { setRate(Number(d.rate) || 1); frames(d); return; }
      if (d.__pp === 'cmd') { if (!exec(d.cmd, Number(d.arg) || 0)) frames(d); return; }
      if (d.type === 'PLAYER_EVENT' || typeof d.currentTime === 'number') post({ kind: 'message', origin: ev.origin, data: d });
    });
    window.__ppRate = function(r){ setRate(r); frames({ __pp: 'rate', rate: r }); };
    window.__ppCmd = function(cmd, arg){ if (!exec(cmd, arg)) frames({ __pp: 'cmd', cmd: cmd, arg: arg }); };
    setInterval(function(){
      var v = video(); if (!v) return;
      if (!seeked && v.readyState > 0 && v.duration > START + 10) { try { v.currentTime = START; } catch (e) {} seeked = true; }
      if (!v.paused && v.playbackRate !== wanted) { try { v.playbackRate = wanted; } catch (e) {} }
      if (v.duration > 0) post({ kind: 'video', origin: location.origin, currentTime: v.currentTime, duration: v.duration, ended: v.ended, paused: v.paused });
    }, 1000);
  })(); true;`;
}

type Progress = { time: number; duration: number; ended: boolean; paused?: boolean };

/** Validates an in-page message from an allowlisted provider origin (mirrors the web player's parser). */
function parseProgress(raw: string, allowed: Set<string>): Progress | null {
  let msg: { kind?: string; origin?: string; data?: Record<string, unknown>; currentTime?: number; duration?: number; ended?: boolean; paused?: boolean };
  try { msg = JSON.parse(raw); } catch { return null; }
  if (!msg || typeof msg.origin !== 'string' || !allowed.has(msg.origin)) return null;
  if (msg.kind === 'video') {
    const time = Number(msg.currentTime), duration = Number(msg.duration);
    return Number.isFinite(time) && time >= 0 && Number.isFinite(duration) && duration > 0 ? { time, duration, ended: !!msg.ended, paused: !!msg.paused } : null;
  }
  const data = msg.data;
  if (!data || typeof data !== 'object') return null;
  const inner = (data.type === 'PLAYER_EVENT' && data.data && typeof data.data === 'object' ? data.data : data) as Record<string, unknown>;
  const time = Number(inner.currentTime), duration = Number(inner.duration);
  const ended = typeof inner.event === 'string' && inner.event.toLowerCase() === 'ended';
  if (ended) return { time: Number.isFinite(duration) ? duration : 0, duration: Number.isFinite(duration) ? duration : 0, ended: true };
  return Number.isFinite(time) && time >= 0 ? { time, duration: Number.isFinite(duration) && duration > 0 ? duration : 0, ended: false } : null;
}

const useStyles = themed((c) => ({
  box: { backgroundColor: '#000', borderRadius: 14, overflow: 'hidden', alignSelf: 'center' },
  bar: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 2, paddingRight: 8 },
  hint: { color: c.tertiary, fontSize: 12.5 },
  root: { gap: 10 },
  fsRoot: { flex: 1, backgroundColor: '#000' },
  fsBox: { flex: 1, width: '100%', borderRadius: 0 },
  fsButtons: { position: 'absolute', right: 12, flexDirection: 'row', gap: 8 },
  fsBar: { position: 'absolute', left: 0, right: 0, backgroundColor: 'rgba(0,0,0,0.72)', paddingVertical: 8, paddingLeft: 12 },
  overlay: { ...StyleSheet.absoluteFill as object, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.6)', padding: 16, gap: 10 },
  overlayText: { color: '#fff', fontSize: 14, textAlign: 'center' },
  label: { color: c.text, fontSize: 13, fontWeight: '700', letterSpacing: 0.8, textTransform: 'uppercase', opacity: 0.7 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
}));

export function EmbedPlayer({ type, externalId, season, episode, audio, store, onAudioChange, onPrev, onNext, autoNext, fullscreen, onFullscreen }: {
  type: MediaType;
  externalId: string;
  season: number;
  episode: number;
  audio: AudioTrack;
  store: ProgressStore;
  onAudioChange: (audio: AudioTrack) => void;
  /** Undefined when there is no previous/next episode. */
  onPrev?: () => void;
  onNext?: () => void;
  fullscreen: boolean;
  onFullscreen: (on: boolean) => void;
  autoNext: boolean;
}) {
  const s = useStyles();
  const lib = useLibraryStyles();
  const WebView = useMemo(loadWebView, []);
  const client = useQueryClient();
  const online = useCatalogOnline();
  const { report, finish } = useProgress(store);
  const detail = client.getQueryData<MediaDetail>(mediaQuery(type, externalId, 1).queryKey);

  const resolved = useQuery({
    queryKey: ['playback', 'providers', type, externalId, season, episode, audio],
    queryFn: ({ signal }) => fetchProviders({
      type, id: externalId, season, episode, audio,
      tmdbId: detail?.tmdbId, malId: detail?.malId, anilistId: detail?.anilistId, format: detail?.format,
    }, signal),
    staleTime: 5 * 60_000,
    retry: 1,
  });

  const available = useMemo(() => resolved.data?.providers.filter((p) => p.available && p.embedUrl) ?? [], [resolved.data]);
  const [chosen, setChosen] = useState<EmbedProviderId | null>(null);
  const stored = Storage.getItemSync(PROVIDER_KEY);
  const active = available.find((p) => p.id === chosen)
    ?? available.find((p) => p.id === resolved.data?.recommendedProviderId)
    ?? available.find((p) => p.id === stored)
    ?? available[0];

  const startAtRef = useRef<number | null>(null);
  if (startAtRef.current === null) {
    const saved = store.read();
    startAtRef.current = saved >= MIN_RESUME_SECONDS ? Math.floor(saved) : 0;
  }
  const startAt = startAtRef.current;

  const allowed = useMemo(() => new Set(resolved.data?.securityPolicy.allowedEmbedOrigins ?? []), [resolved.data]);
  const uri = active?.embedUrl ? withPlaybackOptions(active.id, active.embedUrl, startAt) : null;
  const script = useMemo(() => (active ? bridgeScript(startAt, !START_AT_PROVIDERS.has(active.id)) : ''), [active, startAt]);

  const [attempt, setAttempt] = useState(0);
  const [loaded, setLoaded] = useState(false);
  const loadedRef = useRef(false);
  loadedRef.current = loaded;
  const [failed, setFailed] = useState('');
  const [stalled, setStalled] = useState(false);
  useEffect(() => { setLoaded(false); setFailed(''); setStalled(false); }, [uri, attempt]);
  useEffect(() => {
    if (!uri || loaded || failed) return;
    const id = setTimeout(() => setStalled(true), LOAD_TIMEOUT_MS);
    return () => clearTimeout(id);
  }, [uri, loaded, failed, attempt]);

  // Playback clock for subtitles: last reported time plus wall-clock since then.
  const clock = useRef({ time: 0, at: 0, playing: true });
  useEffect(() => { clock.current = { time: startAt, at: Date.now(), playing: true }; }, [startAt, active?.id]);
  const getTime = useMemo(() => () => clock.current.time + (clock.current.playing ? (Date.now() - clock.current.at) / 1000 : 0), []);
  const webRef = useRef<{ injectJavaScript: (script: string) => void } | null>(null);
  const command = (cmd: 'toggle' | 'seek' | 'mute', arg = 0) => webRef.current?.injectJavaScript(`window.__ppCmd && window.__ppCmd('${cmd}', ${arg}); true;`);
  const [speed, setSpeed] = useState(1);
  const [playing, setPlaying] = useState(true);
  const applySpeed = (rate: number) => {
    setSpeed(rate);
    webRef.current?.injectJavaScript(`window.__ppRate && window.__ppRate(${rate}); true;`);
  };
  useEffect(() => { setSpeed(1); }, [active?.id, attempt]);
  const [serversOpen, setServersOpen] = useState(false);
  const [subsOpen, setSubsOpen] = useState(false);
  const [subsWanted, setSubsWanted] = useState(false);
  const subs = useSubtitles({ type, tmdbId: detail?.tmdbId, season, episode, enabled: subsWanted });

  // Providers that failed to load for this episode; fall through to the next one automatically.
  const tried = useRef(new Set<string>());
  useEffect(() => { if (active) tried.current.add(active.id); }, [active]);
  const loadFailed = !loaded && !!(failed || stalled);
  useEffect(() => {
    if (!loadFailed || !active) return;
    const next = available.find((p) => !tried.current.has(p.id));
    if (!next) return;
    toast.info(`${active.name} didn’t load`, `Trying ${next.name}…`);
    setChosen(next.id);
  }, [loadFailed, active, available]);

  function pick(id: EmbedProviderId) {
    setChosen(id);
    try { Storage.setItemSync(PROVIDER_KEY, id); } catch { /* remembered for this session only */ }
  }

  const [blocked, setBlocked] = useState(0);
  useEffect(() => { setBlocked(0); }, [active?.id, attempt]);

  function onMessage(event: WebViewMessageEvent) {
    try {
      const shield = JSON.parse(event.nativeEvent.data) as { kind?: string; blocked?: number };
      if (shield.kind === 'shield') { setBlocked((n) => n + (Number(shield.blocked) || 0)); return; }
    } catch { /* not ours */ }
    const progress = parseProgress(event.nativeEvent.data, allowed);
    if (!progress) return;
    if (progress.ended) {
      finish();
      if (autoNext && onNext) onNext();
      return;
    }
    clock.current = { time: progress.time, at: Date.now(), playing: !progress.paused };
    if (progress.paused !== undefined) setPlaying(!progress.paused);
    if (progress.duration > 0) report(progress.time, progress.duration);
  }

  const entryHost = uri ? site(new URL(uri).hostname) : '';
  function allowRequest(request: { url: string; isTopFrame?: boolean }) {
    if (request.url === 'about:blank' || request.isTopFrame === false) return true;
    try {
      const url = new URL(request.url);
      // Providers often redirect between their own domains while loading; once the player is up, stay put.
      return url.protocol === 'https:' && (!loadedRef.current || allowed.has(url.origin) || site(url.hostname) === entryHost);
    } catch {
      return false;
    }
  }

  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [barOpen, setBarOpen] = useState(false);
  const boxWidth = Math.min(width - 32, 960, Math.max(240, (height - 120) * (16 / 9)));

  const problem = !WebView
    ? 'Playback needs a newer development build. Rebuild the app with "npm run android" (or "npm run ios"), then reopen it.'
    : !online && !resolved.data
    ? 'You’re offline. Playback needs a connection.'
    : resolved.isError
      ? resolved.error.message
      : resolved.data && available.length === 0
        ? 'No playback sources are available for this title right now.'
        : loaded ? '' : failed || (stalled ? 'This server is taking too long to load. Try another server.' : '');

  const controlBar = (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.bar}>
        <Pill label="-10s" icon="play-back" onPress={() => command('seek', -10)} />
        <Pill label={playing ? 'Pause' : 'Play'} icon={playing ? 'pause' : 'play'} selected={playing} onPress={() => { setPlaying((v) => !v); clock.current = { ...clock.current, time: getTime(), at: Date.now(), playing: !clock.current.playing }; command('toggle'); }} />
        <Pill label="+10s" icon="play-forward" onPress={() => command('seek', 10)} />
        {onPrev ? <Pill label="Previous" icon="play-skip-back" onPress={onPrev} /> : null}
        {onNext ? <Pill label="Next" icon="play-skip-forward" onPress={onNext} /> : null}
        {available.length > 0 ? <Pill label={active ? active.name : 'Servers'} icon="server-outline" onPress={() => setServersOpen(true)} /> : null}
        <Pill label={speed === 1 ? 'Speed 1x' : `Speed ${speed}x`} icon="speedometer-outline" selected={speed !== 1} onPress={() => applySpeed(SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length])} />
        <Pill label={subs.active === 'off' ? 'Subtitles' : 'Subtitles on'} icon="text-outline" selected={subs.active !== 'off'} onPress={() => { setSubsWanted(true); setSubsOpen(true); }} />
        {type === 'anime' && active?.supportsSubDub ? (
          <Pill label={audio === 'dub' ? 'Dub' : 'Sub'} icon="mic-outline" onPress={() => onAudioChange(audio === 'dub' ? 'sub' : 'dub')} />
        ) : null}
        <Pill label={blocked > 0 ? `Shield: ${blocked} blocked` : 'Shield on'} icon="shield-checkmark-outline" onPress={() => toast.info('Ad shield', blocked > 0 ? `${blocked} ads, pop-ups and click traps blocked on this server.` : 'Blocks ads, pop-ups and invisible click traps on provider pages.')} />
        <Pill label="Mute" icon="volume-mute-outline" onPress={() => command('mute')} />
        <Pill label={fullscreen ? 'Exit full screen' : 'Full screen'} icon={fullscreen ? 'contract-outline' : 'expand-outline'} onPress={() => onFullscreen(!fullscreen)} />
    </ScrollView>
  );

  return (
    <View style={fullscreen ? s.fsRoot : s.root}>
      <View style={[s.box, fullscreen ? s.fsBox : { width: boxWidth, height: boxWidth * (9 / 16) }]}>
        {WebView && uri && active ? (
          <WebView
            ref={webRef as never}
            nestedScrollEnabled
            overScrollMode="never"
            key={`${active.id}:${uri}:${attempt}`}
            source={{ uri }}
            style={{ flex: 1, backgroundColor: '#000' }}
            injectedJavaScriptBeforeContentLoaded={script}
            injectedJavaScriptBeforeContentLoadedForMainFrameOnly={false}
            onMessage={onMessage}
            onLoadEnd={() => setLoaded(true)}
            onError={(e) => setFailed(e.nativeEvent.description || 'This server could not be loaded.')}
            onHttpError={(e) => {
              // Ads and trackers fail all the time; only the player page itself failing counts, and only before it has loaded.
              const { url, statusCode } = e.nativeEvent;
              try { if (!loadedRef.current && site(new URL(url).hostname) === entryHost) setFailed(`This server returned an error (${statusCode}).`); } catch { /* ignore */ }
            }}
            onShouldStartLoadWithRequest={allowRequest}
            originWhitelist={['https://*', 'about:blank']}
            setSupportMultipleWindows
            onOpenWindow={() => { /* pop-ups and ad tabs are dropped */ }}
            javaScriptCanOpenWindowsAutomatically={false}
            allowsInlineMediaPlayback
            allowsFullscreenVideo
            mediaPlaybackRequiresUserAction={false}
            javaScriptEnabled
            domStorageEnabled
            thirdPartyCookiesEnabled={false}
            sharedCookiesEnabled={false}
            allowsBackForwardNavigationGestures={false}
            mixedContentMode="never"
            userAgent={USER_AGENT}
          />
        ) : null}
        <SubtitleOverlay active={subs.active !== 'off'} getTime={getTime} textAt={subs.textAt} fontScale={boxWidth > 560 ? 1.25 : 1} />
        {(resolved.isLoading || (uri && !loaded && !problem)) ? (
          <View pointerEvents="none" style={s.overlay}><BrandLoader size={40} label={resolved.isLoading ? 'Finding sources…' : 'Loading player…'} /></View>
        ) : null}
        {problem ? (
          <View style={s.overlay}>
            <Text accessibilityLiveRegion="polite" style={s.overlayText}>{problem}</Text>
            <View style={lib.actions}>
              <Action label="Try again" onPress={() => { if (resolved.isError || !resolved.data) void resolved.refetch(); setAttempt((n) => n + 1); }} />
            </View>
          </View>
        ) : null}
      </View>

      {fullscreen ? (
        <>
          <View style={[s.fsButtons, { top: insets.top + 8 }]}>
            <CircleButton icon="options-outline" label="Player options" size={42} active={barOpen} onPress={() => setBarOpen((v) => !v)} />
            <CircleButton icon="contract-outline" label="Exit full screen" size={42} onPress={() => onFullscreen(false)} />
          </View>
          {barOpen ? <View style={[s.fsBar, { top: insets.top + 58 }]}>{controlBar}</View> : null}
        </>
      ) : controlBar}
      {startAt > 0 && !fullscreen ? <Text style={s.hint}>Resumes from {formatTime(startAt)} when the server supports it.</Text> : null}

      <ServerSheet
        open={serversOpen}
        onClose={() => setServersOpen(false)}
        providers={available}
        activeId={active?.id}
        recommendedId={resolved.data?.recommendedProviderId}
        onSelect={(id) => { tried.current = new Set([id]); pick(id); }}
      />
      <SubtitleSheet
        open={subsOpen}
        onClose={() => setSubsOpen(false)}
        lang={subs.lang}
        onLang={subs.setLang}
        options={subs.options}
        loading={subs.loading}
        error={subs.error}
        configured={subs.configured}
        active={subs.active}
        loadingId={subs.loadingId}
        onSelect={(id) => { void subs.select(id); }}
        offset={subs.offset}
        onOffset={subs.nudge}
      />
    </View>
  );
}
