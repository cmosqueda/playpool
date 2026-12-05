import type { MediaType } from '@shared/types';
import type { CapturedSubtitleTrack, EmbedMediaState, SubtitleCue } from './adShieldClient';

export interface SkipInterval {
  startTime: number;
  endTime: number;
  type: 'op' | 'ed';
}

export interface ActiveIntroPrompt {
  label: string;
  targetTime?: number;
  source: 'player' | 'aniskip' | 'heuristic';
}

interface DocumentPiPWindow extends Window {
  documentPictureInPicture?: {
    requestWindow(options?: { width?: number; height?: number }): Promise<Window>;
    window: Window | null;
  };
}

const aniSkipCache = new Map<string, SkipInterval[]>();

export async function fetchAniSkipIntervals(
  malId: number | null | undefined,
  episode: number
): Promise<SkipInterval[]> {
  if (!malId || episode < 1) return [];
  const key = `${malId}:${episode}`;
  const cached = aniSkipCache.get(key);
  if (cached) return cached;

  try {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 3500);
    const res = await fetch(
      `https://api.aniskip.com/v2/skip-times/${malId}/${episode}?types=op&types=ed&episodeLength=0`,
      { signal: controller.signal }
    );
    window.clearTimeout(timer);

    if (!res.ok) {
      aniSkipCache.set(key, []);
      return [];
    }

    const data = (await res.json()) as {
      found?: boolean;
      results?: Array<{
        skipType?: string;
        interval?: { startTime?: number; endTime?: number };
      }>;
    };

    const intervals: SkipInterval[] = [];
    if (data.found && Array.isArray(data.results)) {
      for (const item of data.results) {
        const start = Number(item.interval?.startTime);
        const end = Number(item.interval?.endTime);
        if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) continue;
        if (item.skipType === 'op' || item.skipType === 'ed') {
          intervals.push({ startTime: start, endTime: end, type: item.skipType });
        }
      }
    }

    aniSkipCache.set(key, intervals);
    return intervals;
  } catch {
    aniSkipCache.set(key, []);
    return [];
  }
}

export function resolveActiveIntroPrompt(
  mediaState: EmbedMediaState | null,
  aniSkipIntervals: SkipInterval[],
  mediaType: MediaType
): ActiveIntroPrompt | null {
  if (!mediaState) return null;

  if (mediaState.domSkipIntro?.active) {
    return {
      label: mediaState.domSkipIntro.label || 'Skip Intro',
      source: 'player',
    };
  }

  const t = mediaState.currentTime;

  for (const item of aniSkipIntervals) {
    if (t >= item.startTime && t < item.endTime - 1) {
      return {
        label: item.type === 'ed' ? 'Skip Outro' : 'Skip Intro',
        targetTime: item.endTime,
        source: 'aniskip',
      };
    }
  }

  if (
    (mediaType === 'anime' || mediaType === 'tv') &&
    mediaState.duration >= 900 &&
    mediaState.duration <= 4500 &&
    t >= 5 &&
    t <= (mediaType === 'anime' ? 210 : 180)
  ) {
    const jump = mediaType === 'anime' ? 85 : 60;
    return {
      label: `Skip Intro`,
      targetTime: Math.min(mediaState.duration - 5, t + jump),
      source: 'heuristic',
    };
  }

  return null;
}

export function isDocumentPipSupported(): boolean {
  if (typeof window === 'undefined') return false;
  return Boolean((window as DocumentPiPWindow).documentPictureInPicture?.requestWindow);
}

function formatTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const total = Math.floor(sec);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
}

function parseTimestampToSeconds(ts: string): number {
  const parts = ts.trim().replace(',', '.').split(':');
  if (parts.length === 3) return Number(parts[0]) * 3600 + Number(parts[1]) * 60 + Number(parts[2]);
  if (parts.length === 2) return Number(parts[0]) * 60 + Number(parts[1]);
  return NaN;
}

function parseLocalSubtitleFile(text: string): SubtitleCue[] {
  const cues: SubtitleCue[] = [];
  const blocks = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split(/\n{2,}/);
  for (const block of blocks) {
    const lines = block.trim().split('\n');
    if (lines.length < 2) continue;
    const idx = lines.findIndex((l) => l.includes('-->'));
    if (idx === -1) continue;
    const [rawStart, rawEnd] = lines[idx].split('-->');
    if (!rawStart || !rawEnd) continue;
    const start = parseTimestampToSeconds(rawStart.trim().split(' ')[0]);
    const end = parseTimestampToSeconds(rawEnd.trim().split(' ')[0]);
    if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) continue;
    const cueText = lines
      .slice(idx + 1)
      .join('\n')
      .replace(/<[^>]+>/g, '')
      .replace(/\{\\[^}]+\}/g, '')
      .trim();
    if (cueText) cues.push({ start, end, text: cueText });
  }
  return cues;
}

function isTimestampOrUiNoise(raw: string): boolean {
  const clean = raw.trim();
  if (!clean || clean.length < 2) return true;
  if (
    /^[−\-+]?\d{1,2}:\d{2}(?::\d{2})?(?:\.\d{1,3})?(?:\s*(?:\/|-|–|—|−|\||of|\n)\s*[−\-+]?\d{1,2}:\d{2}(?::\d{2})?(?:\.\d{1,3})?)*$/i.test(
      clean
    )
  ) {
    return true;
  }
  if (/^[\d\s:/.,\-–—−|+()%xX]+$/.test(clean)) return true;
  if (
    /^(1080p|720p|480p|360p|4k|hd|sd|auto|cc|sub|dub|live|play|pause|mute|settings|speed|quality|skip intro|skip opening|loading\.{0,3})$/i.test(
      clean
    )
  ) {
    return true;
  }
  return false;
}

function sanitizeSubtitleDisplay(raw: string): string {
  const trimmed = (raw || '').trim();
  return isTimestampOrUiNoise(trimmed) ? '' : trimmed;
}

function lookupCueAtTime(cues: SubtitleCue[], timeSeconds: number): string {
  if (!cues.length) return '';
  let lo = 0;
  let hi = cues.length - 1;
  let startIdx = 0;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (cues[mid].start <= timeSeconds) {
      startIdx = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  const scanFrom = Math.max(0, startIdx - 6);
  const hits: string[] = [];
  for (let i = scanFrom; i < cues.length; i++) {
    const c = cues[i];
    if (c.start > timeSeconds + 0.05) break;
    if (timeSeconds >= c.start - 0.02 && timeSeconds <= c.end + 0.02) {
      hits.push(c.text);
    }
  }
  return hits.join('\n');
}

// Crisp Lucide-style SVG icon strings for zero-dependency Document PiP rendering
const ICONS = {
  play: `<svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor"><path d="M6 4.75a1.25 1.25 0 0 1 1.9-.1l11.2 6.75a1.25 1.25 0 0 1 0 2.14L7.9 20.29A1.25 1.25 0 0 1 6 19.22V4.75z"/></svg>`,
  pause: `<svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor"><rect x="6" y="4" width="4.5" height="16" rx="1.4"/><rect x="13.5" y="4" width="4.5" height="16" rx="1.4"/></svg>`,
  rewind10: `<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/><text x="12" y="15.2" text-anchor="middle" font-size="7.5" font-weight="700" fill="currentColor" stroke="none">10</text></svg>`,
  forward10: `<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a9 9 0 1 1-3-6.7L21 8"/><path d="M21 3v5h-5"/><text x="12" y="15.2" text-anchor="middle" font-size="7.5" font-weight="700" fill="currentColor" stroke="none">10</text></svg>`,
  fastForward: `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polygon points="13 19 22 12 13 5 13 19"/><polygon points="2 19 11 12 2 5 2 19"/></svg>`,
  skipIntro: `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><polygon points="5 4 15 12 5 20 5 4"/><line x1="19" y1="5" x2="19" y2="19"/></svg>`,
  cc: `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="4" width="20" height="16" rx="3"/><path d="M10 9.5a2.5 2.5 0 1 0 0 5"/><path d="M17 9.5a2.5 2.5 0 1 0 0 5"/></svg>`,
  speed: `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m12 14 4-4"/><path d="M3.34 19a10 10 0 1 1 17.32 0"/></svg>`,
  volumeOn: `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/></svg>`,
  volumeOff: `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="22" y1="9" x2="16" y2="15"/><line x1="16" y1="9" x2="22" y2="15"/></svg>`,
  backToTab: `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M15 3h6v6"/><path d="M10 14 21 3"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/></svg>`,
  upload: `<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg>`,
};

export interface DocumentPipController {
  updateState: (
    state: EmbedMediaState,
    intro: ActiveIntroPrompt | null,
    capturedTracks: CapturedSubtitleTrack[],
    crossFrameSubtitleText: string
  ) => void;
  updateLiveSubtitle: (text: string) => void;
  setSubtitleOffset: (offset: number) => void;
  handleEmbedSignal: (data: Record<string, unknown>) => void;
  close: () => void;
  isOpen: () => boolean;
}

export async function openPlayPoolDocumentPip(options: {
  title: string;
  initialState: EmbedMediaState | null;
  initialIntro: ActiveIntroPrompt | null;
  initialCapturedTracks: CapturedSubtitleTrack[];
  initialCrossFrameSubtitle: string;
  initialSubtitleOffset?: number;
  onSubtitleOffsetChange?: (offset: number) => void;
  sendToEmbed: (payload: Record<string, unknown>) => void;
  onClose: () => void;
}): Promise<DocumentPipController> {
  const api = (window as DocumentPiPWindow).documentPictureInPicture;
  if (!api?.requestWindow) {
    throw new Error('Chrome Document Picture-in-Picture requires Chrome 116 or newer.');
  }

  try {
    window.postMessage({ type: 'PLAYPOOL_ALLOW_PIP_ONCE' }, window.location.origin);
  } catch {
    // ignore
  }

  const pipWin = await api.requestWindow({ width: 620, height: 376 });
  const doc = pipWin.document;
  doc.title = `${options.title} — PlayPool PiP`;

  const style = doc.createElement('style');
  style.textContent = `
    * { box-sizing: border-box; margin: 0; padding: 0; }
    html, body {
      width: 100%; height: 100%; overflow: hidden; background: #000; color: #f5f5f7;
      font-family: -apple-system, BlinkMacSystemFont, "SF Pro Display", "Segoe UI", Roboto, sans-serif;
      user-select: none; -webkit-font-smoothing: antialiased;
    }
    .stage {
      position: relative; width: 100%; height: 100%; background: #050507;
      display: flex; align-items: center; justify-content: center; overflow: hidden;
    }
    video {
      width: 100%; height: 100%; object-fit: contain; background: #000; cursor: pointer;
    }

    .fallback-msg {
      position: absolute; inset: 0; display: flex; flex-direction: column;
      align-items: center; justify-content: center; gap: 6px; padding: 24px; text-align: center;
      background: radial-gradient(circle at center, rgba(28,28,32,0.92), #050507);
      pointer-events: none;
    }
    .fallback-msg.hidden { display: none; }
    .fallback-title { font-size: 14px; font-weight: 600; color: #fff; }
    .fallback-sub { font-size: 12px; color: rgba(235,235,245,0.58); max-width: 340px; }

    /* Center brief HUD feedback */
    .hud-pill {
      position: absolute; top: 50%; left: 50%; transform: translate(-50%, -50%) scale(0.92);
      background: rgba(18, 18, 22, 0.82); color: #fff;
      border: 1px solid rgba(255,255,255,0.14); backdrop-filter: blur(14px);
      padding: 8px 16px; border-radius: 999px; font-size: 13px; font-weight: 700;
      letter-spacing: -0.01em; pointer-events: none; opacity: 0;
      transition: opacity 0.16s ease, transform 0.16s ease; z-index: 20;
    }
    .hud-pill.show { opacity: 1; transform: translate(-50%, -50%) scale(1); }

    /* Top glass bar */
    .top-bar {
      position: absolute; top: 0; left: 0; right: 0; padding: 11px 14px 20px;
      background: linear-gradient(to bottom, rgba(0,0,0,0.82) 15%, transparent);
      display: flex; align-items: center; justify-content: space-between; gap: 10px;
      opacity: 0; transition: opacity 0.22s ease; pointer-events: none; z-index: 12;
    }
    .stage.chrome-visible .top-bar, .stage.paused .top-bar, .stage.menu-open .top-bar {
      opacity: 1; pointer-events: auto;
    }
    .title-wrap { display: flex; align-items: center; gap: 8px; min-width: 0; }
    .live-dot {
      width: 7px; height: 7px; border-radius: 50%; background: #30d158; flex-shrink: 0;
      box-shadow: 0 0 8px rgba(48, 209, 88, 0.7);
    }
    .video-title {
      font-size: 12.5px; font-weight: 600; color: rgba(255,255,255,0.94);
      white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
    }
    .icon-pill {
      display: inline-flex; align-items: center; gap: 5px;
      background: rgba(28, 28, 32, 0.78); color: #f5f5f7;
      border: 1px solid rgba(255,255,255,0.14); backdrop-filter: blur(12px);
      border-radius: 999px; padding: 5px 10px; font-size: 11px; font-weight: 600;
      cursor: pointer; transition: background 0.15s ease, transform 0.12s ease;
    }
    .icon-pill:hover { background: rgba(54, 54, 60, 0.92); }
    .icon-pill:active { transform: scale(0.96); }

    /* Subtitle overlay */
    .subtitle-wrap {
      position: absolute; left: 16px; right: 16px; bottom: 20px;
      display: flex; justify-content: center; pointer-events: none; text-align: center;
      transition: bottom 0.22s ease; z-index: 10;
    }
    .stage.chrome-visible .subtitle-wrap, .stage.paused .subtitle-wrap, .stage.menu-open .subtitle-wrap {
      bottom: 92px;
    }
    .subtitle-text {
      display: inline-block; max-width: 92%;
      color: #fff; padding: 5px 12px; border-radius: 9px; line-height: 1.38; font-weight: 600;
      white-space: pre-line; letter-spacing: -0.005em;
    }
    .subtitle-text.style-box {
      background: rgba(0, 0, 0, 0.76); backdrop-filter: blur(6px);
      box-shadow: 0 2px 10px rgba(0,0,0,0.45);
    }
    .subtitle-text.style-outline {
      background: transparent;
      text-shadow:
        0 1px 2px #000, 0 -1px 2px #000, 1px 0 2px #000, -1px 0 2px #000,
        0 2px 6px rgba(0,0,0,0.95);
    }
    .subtitle-text.empty { display: none; }
    .subtitle-text.size-sm { font-size: 13px; }
    .subtitle-text.size-md { font-size: 16.5px; }
    .subtitle-text.size-lg { font-size: 21px; }

    /* Floating Skip Intro Pill */
    .skip-intro-btn {
      position: absolute; right: 14px; bottom: 96px; z-index: 14;
      display: inline-flex; align-items: center; gap: 6px;
      background: rgba(255, 255, 255, 0.95); color: #000; border: 0;
      border-radius: 999px; padding: 7px 14px; font-size: 12px; font-weight: 700;
      box-shadow: 0 8px 24px rgba(0,0,0,0.52); cursor: pointer;
      transition: transform 0.15s ease, bottom 0.22s ease, background 0.15s ease;
    }
    .stage:not(.chrome-visible):not(.paused):not(.menu-open) .skip-intro-btn { bottom: 22px; }
    .skip-intro-btn:hover { background: #fff; transform: scale(1.04); }
    .skip-intro-btn:active { transform: scale(0.97); }
    .skip-intro-btn.hidden { display: none; }

    /* Bottom Frosted Control Dock */
    .controls {
      position: absolute; left: 0; right: 0; bottom: 0; padding: 28px 14px 12px;
      background: linear-gradient(to top, rgba(0,0,0,0.92) 48%, transparent);
      display: flex; flex-direction: column; gap: 8px;
      opacity: 0; transition: opacity 0.22s ease; pointer-events: none; z-index: 15;
    }
    .stage.chrome-visible .controls, .stage.paused .controls, .stage.no-video .controls, .stage.menu-open .controls {
      opacity: 1; pointer-events: auto;
    }

    /* Interactive Scrub Bar with Hover Preview Tooltip */
    .scrub-row { display: flex; align-items: center; gap: 9px; position: relative; }
    .time-label {
      font-size: 11px; font-weight: 600; font-variant-numeric: tabular-nums;
      color: rgba(235,235,245,0.78); min-width: 38px;
    }
    .time-label.right { text-align: right; color: rgba(235,235,245,0.52); }
    .scrub-track-wrap {
      position: relative; flex: 1; height: 18px; display: flex; align-items: center; cursor: pointer;
    }
    .scrub-tooltip {
      position: absolute; bottom: 22px; transform: translateX(-50%);
      background: rgba(24,24,28,0.94); color: #fff; border: 1px solid rgba(255,255,255,0.14);
      padding: 2px 7px; border-radius: 6px; font-size: 10.5px; font-weight: 600;
      font-variant-numeric: tabular-nums; pointer-events: none; opacity: 0; transition: opacity 0.12s ease;
    }
    .scrub-track-wrap:hover .scrub-tooltip { opacity: 1; }
    input[type="range"].scrub {
      -webkit-appearance: none; appearance: none; width: 100%; height: 4px;
      border-radius: 999px; background: rgba(255,255,255,0.22); outline: none; cursor: pointer;
      transition: height 0.12s ease;
    }
    .scrub-track-wrap:hover input[type="range"].scrub { height: 6px; }
    input[type="range"].scrub::-webkit-slider-thumb {
      -webkit-appearance: none; appearance: none; width: 13px; height: 13px;
      border-radius: 50%; background: #fff; box-shadow: 0 1px 6px rgba(0,0,0,0.6);
      cursor: pointer; transition: transform 0.12s ease;
    }
    input[type="range"].scrub::-webkit-slider-thumb:hover { transform: scale(1.18); }

    /* Icon Button Row */
    .btn-row { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
    .btn-group { display: flex; align-items: center; gap: 5px; position: relative; }

    .ctrl-btn {
      display: inline-flex; align-items: center; justify-content: center; gap: 4px;
      height: 32px; min-width: 32px; padding: 0 8px;
      background: rgba(255,255,255,0.1); color: #f5f5f7; border: 1px solid rgba(255,255,255,0.08);
      border-radius: 10px; font-size: 11.5px; font-weight: 600; cursor: pointer;
      transition: background 0.15s ease, transform 0.12s ease, border-color 0.15s ease;
      position: relative;
    }
    .ctrl-btn:hover { background: rgba(255,255,255,0.2); border-color: rgba(255,255,255,0.16); }
    .ctrl-btn:active { transform: scale(0.94); }
    .ctrl-btn.play-primary {
      width: 36px; height: 34px; padding: 0; border-radius: 11px;
      background: #fff; color: #000; border-color: transparent;
    }
    .ctrl-btn.play-primary:hover { background: rgba(255,255,255,0.9); }
    .ctrl-btn.active {
      background: rgba(56, 189, 248, 0.24); color: #7dd3fc; border-color: rgba(125, 211, 252, 0.45);
    }
    .cc-dot {
      position: absolute; top: 4px; right: 4px; width: 5px; height: 5px;
      border-radius: 50%; background: #30d158; display: none;
    }
    .cc-dot.show { display: block; }

    /* Popover Panels (CC & Speed) */
    .popover {
      position: absolute; right: 0; bottom: 40px; width: 230px;
      background: rgba(22, 22, 26, 0.96); border: 1px solid rgba(255,255,255,0.14);
      border-radius: 14px; padding: 10px; backdrop-filter: blur(20px);
      box-shadow: 0 12px 34px rgba(0,0,0,0.65); z-index: 30;
      display: none; flex-direction: column; gap: 8px;
    }
    .popover.open { display: flex; }
    .popover.speed-pop { width: 170px; }
    .pop-title {
      font-size: 10.5px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.06em;
      color: rgba(235,235,245,0.48); padding: 0 4px;
    }
    .track-list {
      display: flex; flex-direction: column; gap: 3px; max-height: 120px; overflow-y: auto;
    }
    .pop-item {
      display: flex; align-items: center; justify-content: space-between;
      width: 100%; border: 0; border-radius: 8px; padding: 6px 8px;
      background: transparent; color: rgba(245,245,247,0.82);
      font-size: 12px; font-weight: 500; text-align: left; cursor: pointer;
    }
    .pop-item:hover { background: rgba(255,255,255,0.1); color: #fff; }
    .pop-item.selected { background: rgba(56, 189, 248, 0.24); color: #7dd3fc; font-weight: 600; }

    .pop-row { display: flex; align-items: center; justify-content: space-between; gap: 6px; padding-top: 6px; border-top: 1px solid rgba(255,255,255,0.08); }
    .seg-mini { display: inline-flex; background: rgba(255,255,255,0.08); border-radius: 8px; padding: 2px; gap: 2px; }
    .seg-mini button {
      border: 0; background: transparent; color: rgba(235,235,245,0.65);
      font-size: 11px; font-weight: 600; padding: 3px 7px; border-radius: 6px; cursor: pointer;
    }
    .seg-mini button.selected { background: rgba(255,255,255,0.2); color: #fff; }
    .speed-grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 4px; }
    .upload-btn {
      display: inline-flex; align-items: center; justify-content: center; gap: 5px;
      width: 100%; border: 1px dashed rgba(255,255,255,0.2); background: rgba(255,255,255,0.04);
      color: rgba(245,245,247,0.82); border-radius: 8px; padding: 6px 8px;
      font-size: 11px; font-weight: 600; cursor: pointer;
    }
    .upload-btn:hover { background: rgba(255,255,255,0.1); color: #fff; }
  `;
  doc.head.appendChild(style);

  doc.body.innerHTML = `
    <div id="stage" class="stage paused no-video chrome-visible">
      <video id="pipVideo" autoplay muted playsinline></video>

      <div id="fallbackMsg" class="fallback-msg">
        <div class="fallback-title">Connecting video stream…</div>
        <div class="fallback-sub">Live subtitles, scrubbing, Skip Intro &amp; speed controls are ready below.</div>
      </div>

      <div id="hudPill" class="hud-pill"></div>

      <div class="top-bar">
        <div class="title-wrap">
          <span class="live-dot"></span>
          <span id="titleEl" class="video-title"></span>
        </div>
        <button id="backTabBtn" type="button" class="icon-pill" title="Return to PlayPool tab">
          ${ICONS.backToTab}
          <span>Tab</span>
        </button>
      </div>

      <div class="subtitle-wrap">
        <span id="subText" class="subtitle-text style-box size-md empty"></span>
      </div>

      <button id="skipIntroBtn" type="button" class="skip-intro-btn hidden">
        ${ICONS.skipIntro}
        <span id="skipIntroLabel">Skip Intro</span>
      </button>

      <div class="controls">
        <div class="scrub-row">
          <span id="curTime" class="time-label">0:00</span>
          <div id="scrubWrap" class="scrub-track-wrap">
            <span id="scrubTooltip" class="scrub-tooltip">0:00</span>
            <input id="scrubBar" class="scrub" type="range" min="0" max="100" step="0.5" value="0" />
          </div>
          <span id="durTime" class="time-label right">0:00</span>
        </div>

        <div class="btn-row">
          <div class="btn-group">
            <button id="playBtn" type="button" class="ctrl-btn play-primary" title="Play / Pause (Space)">${ICONS.play}</button>
            <button id="rw10Btn" type="button" class="ctrl-btn" title="Rewind 10s (Left Arrow)">${ICONS.rewind10}</button>
            <button id="fw10Btn" type="button" class="ctrl-btn" title="Forward 10s (Right Arrow)">${ICONS.forward10}</button>
            <button id="jump85Btn" type="button" class="ctrl-btn" title="Jump +85s (OP / Intro)">${ICONS.fastForward}<span>85s</span></button>
            <button id="muteBtn" type="button" class="ctrl-btn" title="Mute / Unmute (M)">${ICONS.volumeOn}</button>
          </div>

          <div class="btn-group">
            <button id="ccBtn" type="button" class="ctrl-btn" title="Subtitles &amp; Captions">
              ${ICONS.cc}
              <span id="ccDot" class="cc-dot"></span>
            </button>
            <button id="speedBtn" type="button" class="ctrl-btn" title="Playback Speed">
              ${ICONS.speed}
              <span id="speedLabel">1x</span>
            </button>

            <!-- Subtitles Popover -->
            <div id="ccPopover" class="popover">
              <div class="pop-title">Subtitles</div>
              <div id="trackList" class="track-list"></div>
              <div class="pop-row">
                <span class="pop-title">Size</span>
                <div id="sizeSeg" class="seg-mini">
                  <button type="button" data-size="sm">S</button>
                  <button type="button" data-size="md" class="selected">M</button>
                  <button type="button" data-size="lg">L</button>
                </div>
              </div>
              <div class="pop-row">
                <span class="pop-title">Style</span>
                <div id="styleSeg" class="seg-mini">
                  <button type="button" data-style="box" class="selected">Box</button>
                  <button type="button" data-style="outline">Outline</button>
                </div>
              </div>
              <div class="pop-row">
                <span class="pop-title">Sync</span>
                <div class="seg-mini">
                  <button id="offsetMinus" type="button">-0.25s</button>
                  <button id="offsetVal" type="button" class="selected">0.00s</button>
                  <button id="offsetPlus" type="button">+0.25s</button>
                </div>
              </div>
              <label class="upload-btn">
                ${ICONS.upload}
                <span>Load .srt / .vtt file</span>
                <input id="localSubInput" type="file" accept=".srt,.vtt,text/vtt" style="display:none" />
              </label>
            </div>

            <!-- Speed Popover -->
            <div id="speedPopover" class="popover speed-pop">
              <div class="pop-title">Playback Speed</div>
              <div id="speedGrid" class="speed-grid"></div>
            </div>
          </div>
        </div>
      </div>
    </div>
  `;

  const stageEl = doc.getElementById('stage') as HTMLDivElement;
  const videoEl = doc.getElementById('pipVideo') as HTMLVideoElement;
  const fallbackEl = doc.getElementById('fallbackMsg') as HTMLDivElement;
  const hudPill = doc.getElementById('hudPill') as HTMLDivElement;
  const titleEl = doc.getElementById('titleEl') as HTMLSpanElement;
  const backTabBtn = doc.getElementById('backTabBtn') as HTMLButtonElement;
  const subTextEl = doc.getElementById('subText') as HTMLSpanElement;
  const skipIntroBtn = doc.getElementById('skipIntroBtn') as HTMLButtonElement;
  const skipIntroLabel = doc.getElementById('skipIntroLabel') as HTMLSpanElement;
  const curTimeEl = doc.getElementById('curTime') as HTMLSpanElement;
  const durTimeEl = doc.getElementById('durTime') as HTMLSpanElement;
  const scrubWrap = doc.getElementById('scrubWrap') as HTMLDivElement;
  const scrubTooltip = doc.getElementById('scrubTooltip') as HTMLSpanElement;
  const scrubBarEl = doc.getElementById('scrubBar') as HTMLInputElement;
  const playBtn = doc.getElementById('playBtn') as HTMLButtonElement;
  const rw10Btn = doc.getElementById('rw10Btn') as HTMLButtonElement;
  const fw10Btn = doc.getElementById('fw10Btn') as HTMLButtonElement;
  const jump85Btn = doc.getElementById('jump85Btn') as HTMLButtonElement;
  const muteBtn = doc.getElementById('muteBtn') as HTMLButtonElement;
  const ccBtn = doc.getElementById('ccBtn') as HTMLButtonElement;
  const ccDot = doc.getElementById('ccDot') as HTMLSpanElement;
  const ccPopover = doc.getElementById('ccPopover') as HTMLDivElement;
  const trackListEl = doc.getElementById('trackList') as HTMLDivElement;
  const sizeSeg = doc.getElementById('sizeSeg') as HTMLDivElement;
  const styleSeg = doc.getElementById('styleSeg') as HTMLDivElement;
  const offsetMinus = doc.getElementById('offsetMinus') as HTMLButtonElement;
  const offsetVal = doc.getElementById('offsetVal') as HTMLButtonElement;
  const offsetPlus = doc.getElementById('offsetPlus') as HTMLButtonElement;
  const localSubInput = doc.getElementById('localSubInput') as HTMLInputElement;
  const speedBtn = doc.getElementById('speedBtn') as HTMLButtonElement;
  const speedLabel = doc.getElementById('speedLabel') as HTMLSpanElement;
  const speedPopover = doc.getElementById('speedPopover') as HTMLDivElement;
  const speedGrid = doc.getElementById('speedGrid') as HTMLDivElement;

  titleEl.textContent = options.title;

  let closed = false;
  let isScrubbing = false;
  let currentIntro: ActiveIntroPrompt | null = options.initialIntro;
  let currentDuration = options.initialState?.duration || 0;
  let selectedTrackId = 'auto'; // 'auto' | 'off' | 'local' | 'cap-...' | embed track id
  let subtitleOffset = options.initialSubtitleOffset ?? 0;
  let localSubtitleTrack: { label: string; cues: SubtitleCue[] } | null = null;
  let lastTrackSignature = '';
  let lastSpeed = options.initialState?.playbackRate || 1;
  let idleTimer: number | null = null;
  let hudTimer: number | null = null;

  // High-precision local clock extrapolation so PiP captions NEVER lag when main tab is backgrounded
  let latestState: EmbedMediaState | null = options.initialState;
  let latestCapturedTracks: CapturedSubtitleTrack[] = options.initialCapturedTracks;
  let latestCrossFrameSub = options.initialCrossFrameSubtitle;
  let lastSyncMediaTime = options.initialState?.currentTime || 0;
  let lastSyncPerfAt = performance.now();
  let lastRenderedSub = '';
  let pipClockTimer: number | null = null;

  const showHud = (text: string) => {
    hudPill.textContent = text;
    hudPill.classList.add('show');
    if (hudTimer) pipWin.clearTimeout(hudTimer);
    hudTimer = pipWin.setTimeout(() => hudPill.classList.remove('show'), 900);
  };

  const bumpChromeVisibility = () => {
    stageEl.classList.add('chrome-visible');
    if (idleTimer) pipWin.clearTimeout(idleTimer);
    idleTimer = pipWin.setTimeout(() => {
      if (!ccPopover.classList.contains('open') && !speedPopover.classList.contains('open')) {
        stageEl.classList.remove('chrome-visible');
      }
    }, 2400);
  };

  stageEl.addEventListener('mousemove', bumpChromeVisibility);
  stageEl.addEventListener('pointerdown', bumpChromeVisibility);

  const closeMenus = () => {
    ccPopover.classList.remove('open');
    speedPopover.classList.remove('open');
    ccBtn.classList.remove('active');
    speedBtn.classList.remove('active');
    stageEl.classList.remove('menu-open');
  };

  ccBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    const willOpen = !ccPopover.classList.contains('open');
    closeMenus();
    if (willOpen) {
      ccPopover.classList.add('open');
      ccBtn.classList.add('active');
      stageEl.classList.add('menu-open');
    }
  });

  speedBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    const willOpen = !speedPopover.classList.contains('open');
    closeMenus();
    if (willOpen) {
      speedPopover.classList.add('open');
      speedBtn.classList.add('active');
      stageEl.classList.add('menu-open');
    }
  });

  doc.addEventListener('click', (e) => {
    const target = e.target as Node;
    if (!ccPopover.contains(target) && !speedPopover.contains(target)) {
      closeMenus();
    }
  });

  // Render speed options
  const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];
  const renderSpeedMenu = (activeRate: number) => {
    speedLabel.textContent = `${activeRate}x`;
    speedGrid.innerHTML = '';
    for (const rate of SPEEDS) {
      const btn = doc.createElement('button');
      btn.type = 'button';
      btn.className = `pop-item${Math.abs(rate - activeRate) < 0.01 ? ' selected' : ''}`;
      btn.textContent = `${rate}x`;
      btn.addEventListener('click', () => {
        sendCmd('setSpeed', { rate });
        lastSpeed = rate;
        renderSpeedMenu(rate);
        showHud(`Speed ${rate}x`);
        closeMenus();
      });
      speedGrid.appendChild(btn);
    }
  };

  // Local WebRTC loopback receiver
  const sessionId = `pip-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  let peer: RTCPeerConnection | null = null;

  const startReceiverPeer = () => {
    if (typeof RTCPeerConnection === 'undefined') {
      fallbackEl.querySelector('.fallback-title')!.textContent = 'Subtitle & Remote PiP Active';
      return;
    }
    peer = new RTCPeerConnection({ iceServers: [] });
    peer.ontrack = (ev) => {
      if (closed) return;
      const stream = ev.streams[0] ?? new MediaStream([ev.track]);
      videoEl.srcObject = stream;
      videoEl.play().catch(() => {});
      fallbackEl.classList.add('hidden');
      stageEl.classList.remove('no-video');
    };
    peer.onicecandidate = (ev) => {
      if (ev.candidate && !closed) {
        options.sendToEmbed({
          type: 'PLAYPOOL_PIP_ICE_FROM_TOP',
          sessionId,
          candidate: ev.candidate.toJSON ? ev.candidate.toJSON() : ev.candidate,
        });
      }
    };
    options.sendToEmbed({ type: 'PLAYPOOL_PIP_REQUEST_STREAM', sessionId });
  };

  const sendCmd = (action: string, extra?: Record<string, unknown>) => {
    options.sendToEmbed({ type: 'PLAYPOOL_PLAYER_CMD', action, ...(extra || {}) });
  };

  playBtn.addEventListener('click', () => {
    sendCmd('togglePlay');
    bumpChromeVisibility();
  });
  videoEl.addEventListener('click', () => {
    closeMenus();
    sendCmd('togglePlay');
    bumpChromeVisibility();
  });
  rw10Btn.addEventListener('click', () => {
    sendCmd('seekDelta', { delta: -10 });
    showHud('−10s');
  });
  fw10Btn.addEventListener('click', () => {
    sendCmd('seekDelta', { delta: 10 });
    showHud('+10s');
  });
  jump85Btn.addEventListener('click', () => {
    sendCmd('seekDelta', { delta: 85 });
    showHud('+85s');
  });
  muteBtn.addEventListener('click', () => {
    sendCmd('toggleMute');
  });
  skipIntroBtn.addEventListener('click', () => {
    sendCmd('skipIntro', { targetTime: currentIntro?.targetTime });
    showHud(currentIntro?.label || 'Skipped Intro');
  });
  backTabBtn.addEventListener('click', () => {
    try {
      window.postMessage({ type: 'PLAYPOOL_FOCUS_TAB' }, window.location.origin);
      window.focus();
    } catch {
      // ignore
    }
    cleanup();
    try {
      if (!pipWin.closed) pipWin.close();
    } catch {
      // ignore
    }
  });

  // Subtitle size / style / offset / local file upload
  sizeSeg.addEventListener('click', (e) => {
    const btn = (e.target as HTMLElement).closest('button[data-size]') as HTMLButtonElement | null;
    if (!btn) return;
    const sz = btn.dataset.size || 'md';
    sizeSeg.querySelectorAll('button').forEach((b) => b.classList.toggle('selected', b === btn));
    subTextEl.classList.remove('size-sm', 'size-md', 'size-lg');
    subTextEl.classList.add(`size-${sz}`);
  });

  styleSeg.addEventListener('click', (e) => {
    const btn = (e.target as HTMLElement).closest('button[data-style]') as HTMLButtonElement | null;
    if (!btn) return;
    const st = btn.dataset.style || 'box';
    styleSeg.querySelectorAll('button').forEach((b) => b.classList.toggle('selected', b === btn));
    subTextEl.classList.remove('style-box', 'style-outline');
    subTextEl.classList.add(`style-${st}`);
  });

  const applyOffsetUpdate = (nextOffset: number, notifyParent: boolean) => {
    subtitleOffset = Math.max(-30, Math.min(30, Number(nextOffset.toFixed(2))));
    offsetVal.textContent = `${subtitleOffset >= 0 ? '+' : ''}${subtitleOffset.toFixed(2)}s`;
    renderSubtitleOnly();
    if (notifyParent) {
      sendCmd('setSubtitleOffset', { offset: subtitleOffset });
      options.onSubtitleOffsetChange?.(subtitleOffset);
    }
  };
  offsetMinus.addEventListener('click', () => {
    applyOffsetUpdate(subtitleOffset - 0.25, true);
  });
  offsetPlus.addEventListener('click', () => {
    applyOffsetUpdate(subtitleOffset + 0.25, true);
  });
  offsetVal.addEventListener('click', () => {
    applyOffsetUpdate(0, true);
  });

  localSubInput.addEventListener('change', async () => {
    const file = localSubInput.files?.[0];
    if (!file) return;
    try {
      const content = await file.text();
      const cues = parseLocalSubtitleFile(content);
      if (cues.length === 0) {
        showHud('Invalid subtitle file');
        return;
      }
      localSubtitleTrack = { label: file.name.replace(/\.(srt|vtt)$/i, '').slice(0, 22), cues };
      selectedTrackId = 'local';
      lastTrackSignature = ''; // force re-render
      showHud(`Loaded ${cues.length} cues`);
      closeMenus();
    } catch {
      showHud('Could not read file');
    }
  });

  // Scrub bar gradient fill + hover time tooltip (Opal Blue)
  const paintScrubFill = (val: number, max: number) => {
    const pct = max > 0 ? Math.max(0, Math.min(100, (val / max) * 100)) : 0;
    scrubBarEl.style.background = `linear-gradient(to right, #38bdf8 0%, #7dd3fc ${pct}%, rgba(186,230,253,0.22) ${pct}%, rgba(186,230,253,0.22) 100%)`;
  };

  scrubWrap.addEventListener('mousemove', (e) => {
    if (currentDuration <= 0) return;
    const rect = scrubWrap.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
    scrubTooltip.style.left = `${ratio * 100}%`;
    scrubTooltip.textContent = formatTime(ratio * currentDuration);
  });

  scrubBarEl.addEventListener('pointerdown', () => {
    isScrubbing = true;
  });
  scrubBarEl.addEventListener('input', () => {
    const v = Number(scrubBarEl.value);
    curTimeEl.textContent = formatTime(v);
    paintScrubFill(v, currentDuration);
  });
  scrubBarEl.addEventListener('change', () => {
    const target = Number(scrubBarEl.value);
    isScrubbing = false;
    if (Number.isFinite(target)) {
      sendCmd('seek', { time: target });
      paintScrubFill(target, currentDuration);
    }
  });

  pipWin.addEventListener('keydown', (e: KeyboardEvent) => {
    if (e.code === 'Space') {
      e.preventDefault();
      sendCmd('togglePlay');
    } else if (e.code === 'ArrowLeft') {
      e.preventDefault();
      sendCmd('seekDelta', { delta: -10 });
      showHud('−10s');
    } else if (e.code === 'ArrowRight') {
      e.preventDefault();
      sendCmd('seekDelta', { delta: 10 });
      showHud('+10s');
    } else if (e.key === 'm' || e.key === 'M') {
      e.preventDefault();
      sendCmd('toggleMute');
    }
  });

  const renderTrackMenu = (
    embedTracks: EmbedMediaState['tracks'],
    capturedTracks: CapturedSubtitleTrack[]
  ) => {
    const entries: Array<{ id: string; label: string }> = [
      { id: 'auto', label: 'Auto (Recommended)' },
      { id: 'off', label: 'Off' },
    ];
    if (localSubtitleTrack) {
      entries.push({ id: 'local', label: `Local: ${localSubtitleTrack.label}` });
    }
    const seen = new Set<string>();
    for (const ct of capturedTracks) {
      const id = `cap:${ct.id}`;
      if (!seen.has(id)) {
        seen.add(id);
        entries.push({ id, label: `${ct.label} (${ct.cues.length})` });
      }
    }
    for (const et of embedTracks) {
      if (et.id.startsWith('tt-') && !seen.has(et.id)) {
        seen.add(et.id);
        entries.push({ id: et.id, label: et.label });
      }
    }

    const sig = `${selectedTrackId}|${entries.map((x) => `${x.id}:${x.label}`).join(',')}`;
    if (sig === lastTrackSignature) return;
    lastTrackSignature = sig;

    trackListEl.innerHTML = '';
    for (const item of entries) {
      const btn = doc.createElement('button');
      btn.type = 'button';
      btn.className = `pop-item${selectedTrackId === item.id ? ' selected' : ''}`;
      btn.textContent = item.label;
      btn.addEventListener('click', () => {
        selectedTrackId = item.id;
        if (!item.id.startsWith('cap:') && item.id !== 'local') {
          sendCmd('selectSubtitleTrack', { trackId: item.id });
        }
        lastTrackSignature = '';
        renderTrackMenu(embedTracks, capturedTracks);
        showHud(`CC: ${item.label.split(' (')[0]}`);
        closeMenus();
      });
      trackListEl.appendChild(btn);
    }
  };

  const getExtrapolatedTime = (): number => {
    if (!latestState) return 0;
    if (latestState.paused) return lastSyncMediaTime;
    const elapsedSec = Math.max(0, (performance.now() - lastSyncPerfAt) / 1000);
    // Clamp extrapolation to 2.5s max in case stream paused/buffering
    const extrapolated = lastSyncMediaTime + Math.min(elapsedSec, 2.5) * (latestState.playbackRate || 1);
    return currentDuration > 0 ? Math.min(currentDuration, extrapolated) : extrapolated;
  };

  const pickMostRecentCapturedTrack = (
    capturedTracks: CapturedSubtitleTrack[]
  ): CapturedSubtitleTrack | null => {
    if (capturedTracks.length === 0) return null;
    // Prefer most recently loaded English track (reflects latest track selected in player)
    const sorted = [...capturedTracks].sort((a, b) => (b.capturedAt ?? 0) - (a.capturedAt ?? 0));
    return (
      sorted.find((t) => t.label.toLowerCase().includes('english')) ??
      sorted[0] ??
      null
    );
  };

  const resolveSubtitleToShow = (
    state: EmbedMediaState,
    capturedTracks: CapturedSubtitleTrack[],
    crossFrameSub: string,
    effectiveTime: number
  ): string => {
    if (selectedTrackId === 'off') return '';
    const adjustedTime = Math.max(0, effectiveTime + subtitleOffset);

    if (selectedTrackId === 'local' && localSubtitleTrack) {
      return lookupCueAtTime(localSubtitleTrack.cues, adjustedTime);
    }

    if (selectedTrackId.startsWith('cap:')) {
      const targetId = selectedTrackId.slice(4);
      const found = capturedTracks.find((t) => t.id === targetId);
      return found ? lookupCueAtTime(found.cues, adjustedTime) : '';
    }

    if (selectedTrackId.startsWith('tt-')) {
      return state.subtitleText || '';
    }

    // When a custom sync offset is applied OR main tab is background-throttled (>450ms since sync),
    // evaluate the most recently captured .vtt/.srt track against our foreground clock (<50ms).
    const syncAgeMs = performance.now() - lastSyncPerfAt;
    if (Math.abs(subtitleOffset) >= 0.01 || syncAgeMs > 450) {
      const latest = pickMostRecentCapturedTrack(capturedTracks);
      if (latest) {
        const cue = lookupCueAtTime(latest.cues, adjustedTime);
        if (cue) return cue;
      }
    }

    // Otherwise, prefer live <5ms MutationObserver / cuechange subtitle from the active in-frame track
    if (crossFrameSub) return crossFrameSub;
    if (state.subtitleText) return state.subtitleText;

    const latest = pickMostRecentCapturedTrack(capturedTracks);
    if (latest) {
      const cue = lookupCueAtTime(latest.cues, adjustedTime);
      if (cue) return cue;
    }
    return '';
  };

  const renderSubtitleOnly = () => {
    if (closed || !latestState) return;
    const effectiveTime = getExtrapolatedTime();
    const sub = sanitizeSubtitleDisplay(
      resolveSubtitleToShow(latestState, latestCapturedTracks, latestCrossFrameSub, effectiveTime)
    );
    if (sub !== lastRenderedSub) {
      lastRenderedSub = sub;
      subTextEl.textContent = sub;
      subTextEl.classList.toggle('empty', sub.length === 0);
    }
    ccDot.classList.toggle(
      'show',
      selectedTrackId !== 'off' &&
        (sub.length > 0 ||
          latestCapturedTracks.length > 0 ||
          latestState.tracks.length > 0 ||
          Boolean(localSubtitleTrack))
    );
  };

  const renderState = (
    state: EmbedMediaState,
    intro: ActiveIntroPrompt | null,
    capturedTracks: CapturedSubtitleTrack[],
    crossFrameSubtitleText: string
  ) => {
    if (closed) return;
    latestState = state;
    latestCapturedTracks = capturedTracks;
    latestCrossFrameSub = crossFrameSubtitleText;
    lastSyncMediaTime = state.currentTime;
    lastSyncPerfAt = performance.now();

    currentIntro = intro;
    currentDuration = state.duration || 0;

    playBtn.innerHTML = state.paused ? ICONS.play : ICONS.pause;
    muteBtn.innerHTML = state.muted ? ICONS.volumeOff : ICONS.volumeOn;
    stageEl.classList.toggle('paused', state.paused);

    if (state.duration > 0) {
      scrubBarEl.max = String(Math.floor(state.duration));
      durTimeEl.textContent = formatTime(state.duration);
    }
    if (!isScrubbing) {
      scrubBarEl.value = String(Math.floor(state.currentTime));
      curTimeEl.textContent = formatTime(state.currentTime);
      paintScrubFill(state.currentTime, state.duration);
    }

    if (Math.abs(state.playbackRate - lastSpeed) > 0.01) {
      lastSpeed = state.playbackRate;
      renderSpeedMenu(state.playbackRate);
    }

    renderTrackMenu(state.tracks, capturedTracks);
    renderSubtitleOnly();

    if (intro) {
      skipIntroLabel.textContent = intro.label;
      skipIntroBtn.classList.remove('hidden');
    } else {
      skipIntroBtn.classList.add('hidden');
    }
  };

  const cleanup = () => {
    if (closed) return;
    closed = true;
    if (pipClockTimer) pipWin.clearInterval(pipClockTimer);
    if (idleTimer) pipWin.clearTimeout(idleTimer);
    if (hudTimer) pipWin.clearTimeout(hudTimer);
    options.sendToEmbed({ type: 'PLAYPOOL_PIP_CLOSE', sessionId });
    if (peer) {
      try {
        peer.close();
      } catch {
        // ignore
      }
      peer = null;
    }
    options.onClose();
  };

  pipWin.addEventListener('pagehide', cleanup, { once: true });

  // High-frequency foreground subtitle ticker inside PiP window (immune to background-tab throttling!)
  pipClockTimer = pipWin.setInterval(() => {
    if (closed || !latestState || latestState.paused) return;
    renderSubtitleOnly();
  }, 50);

  renderSpeedMenu(lastSpeed);
  offsetVal.textContent = `${subtitleOffset >= 0 ? '+' : ''}${subtitleOffset.toFixed(2)}s`;
  if (options.initialState) {
    renderState(
      options.initialState,
      options.initialIntro,
      options.initialCapturedTracks,
      options.initialCrossFrameSubtitle
    );
  }
  startReceiverPeer();
  bumpChromeVisibility();

  pipWin.setTimeout(() => {
    if (!closed && !videoEl.srcObject) {
      const t = fallbackEl.querySelector('.fallback-title');
      if (t) t.textContent = 'Subtitle & Remote PiP Active';
    }
  }, 3500);

  return {
    updateState: renderState,
    updateLiveSubtitle: (text: string) => {
      if (closed) return;
      latestCrossFrameSub = text;
      lastSyncPerfAt = performance.now();
      if (latestState) {
        latestState = { ...latestState, subtitleText: text };
        renderSubtitleOnly();
      }
    },
    setSubtitleOffset: (offset: number) => {
      if (closed) return;
      applyOffsetUpdate(offset, false);
    },
    handleEmbedSignal: (data: Record<string, unknown>) => {
      if (closed || !peer || data.sessionId !== sessionId) return;

      if (data.type === 'PLAYPOOL_PIP_OFFER' && data.sdp) {
        peer
          .setRemoteDescription(new RTCSessionDescription(data.sdp as RTCSessionDescriptionInit))
          .then(() => peer!.createAnswer())
          .then((answer) =>
            peer!.setLocalDescription(answer).then(() => {
              options.sendToEmbed({
                type: 'PLAYPOOL_PIP_ANSWER',
                sessionId,
                sdp: { type: answer.type, sdp: answer.sdp },
              });
            })
          )
          .catch(() => {});
      } else if (data.type === 'PLAYPOOL_PIP_ICE_FROM_EMBED' && data.candidate) {
        peer.addIceCandidate(new RTCIceCandidate(data.candidate as RTCIceCandidateInit)).catch(() => {});
      } else if (data.type === 'PLAYPOOL_PIP_STREAM_UNAVAILABLE') {
        const t = fallbackEl.querySelector('.fallback-title');
        if (t) t.textContent = 'Subtitle & Remote PiP Active';
      }
    },
    close: () => {
      cleanup();
      try {
        if (!pipWin.closed) pipWin.close();
      } catch {
        // ignore
      }
    },
    isOpen: () => !closed && !pipWin.closed,
  };
}
