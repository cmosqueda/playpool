import type { MediaType } from '@shared/types';
import type { EmbedMediaState } from './adShieldClient';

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

/**
 * Fetches community-crowdsourced anime OP/ED timestamps from the public AniSkip API.
 */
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

/**
 * Resolves whether a "Skip Intro" / "Skip Outro" prompt should be shown right now.
 */
export function resolveActiveIntroPrompt(
  mediaState: EmbedMediaState | null,
  aniSkipIntervals: SkipInterval[],
  mediaType: MediaType
): ActiveIntroPrompt | null {
  if (!mediaState) return null;

  // 1. Exact player DOM skip button detected inside the embed
  if (mediaState.domSkipIntro?.active) {
    return {
      label: mediaState.domSkipIntro.label || 'Skip Intro',
      source: 'player',
    };
  }

  const t = mediaState.currentTime;

  // 2. Exact AniSkip community timestamp
  for (const item of aniSkipIntervals) {
    if (t >= item.startTime && t < item.endTime - 1) {
      return {
        label: item.type === 'ed' ? 'Skip Outro' : 'Skip Intro',
        targetTime: item.endTime,
        source: 'aniskip',
      };
    }
  }

  // 3. Episode heuristic for anime / TV openings when no exact timestamp exists
  if (
    (mediaType === 'anime' || mediaType === 'tv') &&
    mediaState.duration >= 900 &&
    mediaState.duration <= 4500 &&
    t >= 5 &&
    t <= (mediaType === 'anime' ? 210 : 180)
  ) {
    const jump = mediaType === 'anime' ? 85 : 60;
    return {
      label: `Skip Intro (+${jump}s)`,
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

export interface DocumentPipController {
  updateState: (state: EmbedMediaState, intro: ActiveIntroPrompt | null) => void;
  handleEmbedSignal: (data: Record<string, unknown>) => void;
  close: () => void;
  isOpen: () => boolean;
}

export async function openPlayPoolDocumentPip(options: {
  title: string;
  initialState: EmbedMediaState | null;
  initialIntro: ActiveIntroPrompt | null;
  sendToEmbed: (payload: Record<string, unknown>) => void;
  onClose: () => void;
}): Promise<DocumentPipController> {
  const api = (window as DocumentPiPWindow).documentPictureInPicture;
  if (!api?.requestWindow) {
    throw new Error('Chrome Document Picture-in-Picture requires Chrome 116 or newer.');
  }

  // Notify PlayPool Chrome Shield extension synchronously so the tab popup killer preserves this PiP window
  try {
    window.postMessage({ type: 'PLAYPOOL_ALLOW_PIP_ONCE' }, window.location.origin);
  } catch {
    // ignore
  }

  const pipWin = await api.requestWindow({ width: 580, height: 360 });
  const doc = pipWin.document;
  doc.title = `${options.title} — PlayPool PiP`;

  const style = doc.createElement('style');
  style.textContent = `
    * { box-sizing: border-box; margin: 0; padding: 0; }
    html, body {
      width: 100%; height: 100%; overflow: hidden; background: #000; color: #f5f5f7;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      user-select: none;
    }
    .stage {
      position: relative; width: 100%; height: 100%; background: #050507;
      display: flex; align-items: center; justify-content: center;
    }
    video {
      width: 100%; height: 100%; object-fit: contain; background: #000; cursor: pointer;
    }
    .fallback-msg {
      position: absolute; inset: 0; display: flex; flex-direction: column;
      align-items: center; justify-content: center; gap: 6px; padding: 24px; text-align: center;
      background: radial-gradient(circle at center, rgba(28,28,30,0.92), #050507);
      pointer-events: none;
    }
    .fallback-msg.hidden { display: none; }
    .fallback-title { font-size: 14px; font-weight: 600; color: #fff; }
    .fallback-sub { font-size: 12px; color: rgba(235,235,245,0.6); max-width: 340px; }

    .top-bar {
      position: absolute; top: 0; left: 0; right: 0; padding: 10px 14px;
      background: linear-gradient(to bottom, rgba(0,0,0,0.78), transparent);
      display: flex; align-items: center; justify-content: space-between; gap: 8px;
      opacity: 0; transition: opacity 0.2s ease; pointer-events: none;
    }
    .stage:hover .top-bar, .stage.paused .top-bar { opacity: 1; pointer-events: auto; }
    .video-title {
      font-size: 12px; font-weight: 600; color: rgba(255,255,255,0.92);
      white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
    }
    .top-pills { display: flex; align-items: center; gap: 6px; flex-shrink: 0; }
    .pill-select, .pill-btn {
      background: rgba(28,28,30,0.85); color: #f5f5f7; border: 1px solid rgba(255,255,255,0.16);
      border-radius: 999px; padding: 3px 9px; font-size: 11px; font-weight: 600; cursor: pointer;
      backdrop-filter: blur(10px);
    }
    .pill-btn:hover, .pill-select:hover { background: rgba(58,58,62,0.95); }

    .subtitle-wrap {
      position: absolute; left: 16px; right: 16px; bottom: 84px;
      display: flex; justify-content: center; pointer-events: none; text-align: center;
      transition: bottom 0.2s ease;
    }
    .stage:not(:hover):not(.paused) .subtitle-wrap { bottom: 20px; }
    .subtitle-text {
      display: inline-block; max-width: 92%;
      background: rgba(0, 0, 0, 0.72); color: #fff;
      padding: 4px 11px; border-radius: 8px; line-height: 1.35; font-weight: 600;
      text-shadow: 0 1px 3px rgba(0,0,0,0.95);
      white-space: pre-line;
    }
    .subtitle-text.empty { display: none; }
    .subtitle-text.size-sm { font-size: 13px; }
    .subtitle-text.size-md { font-size: 16px; }
    .subtitle-text.size-lg { font-size: 20px; }

    .skip-intro-btn {
      position: absolute; right: 14px; bottom: 92px;
      display: inline-flex; align-items: center; gap: 6px;
      background: rgba(255, 255, 255, 0.94); color: #000; border: 0;
      border-radius: 999px; padding: 7px 14px; font-size: 12px; font-weight: 700;
      box-shadow: 0 6px 20px rgba(0,0,0,0.45); cursor: pointer;
      transition: transform 0.15s ease, background 0.15s ease;
    }
    .skip-intro-btn:hover { background: #fff; transform: scale(1.03); }
    .skip-intro-btn.hidden { display: none; }

    .controls {
      position: absolute; left: 0; right: 0; bottom: 0; padding: 24px 12px 10px;
      background: linear-gradient(to top, rgba(0,0,0,0.92) 45%, transparent);
      display: flex; flex-direction: column; gap: 6px;
      opacity: 0; transition: opacity 0.2s ease; pointer-events: none;
    }
    .stage:hover .controls, .stage.paused .controls, .stage.no-video .controls {
      opacity: 1; pointer-events: auto;
    }

    .scrub-row { display: flex; align-items: center; gap: 8px; }
    .time-label { font-size: 11px; font-variant-numeric: tabular-nums; color: rgba(235,235,245,0.75); min-width: 38px; }
    .time-label.right { text-align: right; }
    input[type="range"].scrub {
      flex: 1; height: 4px; accent-color: #0a84ff; cursor: pointer;
    }

    .btn-row { display: flex; align-items: center; justify-content: space-between; gap: 6px; }
    .btn-group { display: flex; align-items: center; gap: 5px; }
    .ctrl-btn {
      background: rgba(255,255,255,0.12); color: #fff; border: 0;
      border-radius: 8px; padding: 5px 9px; font-size: 11.5px; font-weight: 600;
      cursor: pointer; transition: background 0.15s ease;
    }
    .ctrl-btn:hover { background: rgba(255,255,255,0.22); }
    .ctrl-btn.primary { background: #fff; color: #000; min-width: 64px; }
    .ctrl-btn.primary:hover { background: rgba(255,255,255,0.9); }
    select.speed-select {
      background: rgba(255,255,255,0.12); color: #fff; border: 1px solid rgba(255,255,255,0.14);
      border-radius: 8px; padding: 4px 6px; font-size: 11.5px; font-weight: 600; cursor: pointer;
    }
    select.speed-select option, .pill-select option { background: #1c1c1e; color: #fff; }
  `;
  doc.head.appendChild(style);

  doc.body.innerHTML = `
    <div id="stage" class="stage paused no-video">
      <video id="pipVideo" autoplay muted playsinline></video>
      <div id="fallbackMsg" class="fallback-msg">
        <div class="fallback-title">Connecting video stream…</div>
        <div class="fallback-sub">Live subtitles, scrubbing, speed &amp; Skip Intro are ready below.</div>
      </div>

      <div class="top-bar">
        <span id="titleEl" class="video-title"></span>
        <div class="top-pills">
          <select id="subSelect" class="pill-select" title="Subtitle Track">
            <option value="auto">CC: Auto</option>
            <option value="off">CC: Off</option>
          </select>
          <button id="fontSizeBtn" type="button" class="pill-btn" title="Subtitle Size">Aa: M</button>
        </div>
      </div>

      <div class="subtitle-wrap">
        <span id="subText" class="subtitle-text size-md empty"></span>
      </div>

      <button id="skipIntroBtn" type="button" class="skip-intro-btn hidden">Skip Intro</button>

      <div class="controls">
        <div class="scrub-row">
          <span id="curTime" class="time-label">0:00</span>
          <input id="scrubBar" class="scrub" type="range" min="0" max="100" step="0.5" value="0" />
          <span id="durTime" class="time-label right">0:00</span>
        </div>
        <div class="btn-row">
          <div class="btn-group">
            <button id="playBtn" type="button" class="ctrl-btn primary">Play</button>
            <button id="rw10Btn" type="button" class="ctrl-btn" title="Rewind 10s">-10s</button>
            <button id="fw10Btn" type="button" class="ctrl-btn" title="Forward 10s">+10s</button>
            <button id="jump85Btn" type="button" class="ctrl-btn" title="Jump +85s (OP/Intro)">+85s</button>
          </div>
          <div class="btn-group">
            <select id="speedSelect" class="speed-select" title="Playback Speed">
              <option value="0.5">0.5x</option>
              <option value="0.75">0.75x</option>
              <option value="1" selected>1x</option>
              <option value="1.25">1.25x</option>
              <option value="1.5">1.5x</option>
              <option value="1.75">1.75x</option>
              <option value="2">2x</option>
            </select>
          </div>
        </div>
      </div>
    </div>
  `;

  const stageEl = doc.getElementById('stage') as HTMLDivElement;
  const videoEl = doc.getElementById('pipVideo') as HTMLVideoElement;
  const fallbackEl = doc.getElementById('fallbackMsg') as HTMLDivElement;
  const titleEl = doc.getElementById('titleEl') as HTMLSpanElement;
  const subSelectEl = doc.getElementById('subSelect') as HTMLSelectElement;
  const fontSizeBtn = doc.getElementById('fontSizeBtn') as HTMLButtonElement;
  const subTextEl = doc.getElementById('subText') as HTMLSpanElement;
  const skipIntroBtn = doc.getElementById('skipIntroBtn') as HTMLButtonElement;
  const curTimeEl = doc.getElementById('curTime') as HTMLSpanElement;
  const durTimeEl = doc.getElementById('durTime') as HTMLSpanElement;
  const scrubBarEl = doc.getElementById('scrubBar') as HTMLInputElement;
  const playBtn = doc.getElementById('playBtn') as HTMLButtonElement;
  const rw10Btn = doc.getElementById('rw10Btn') as HTMLButtonElement;
  const fw10Btn = doc.getElementById('fw10Btn') as HTMLButtonElement;
  const jump85Btn = doc.getElementById('jump85Btn') as HTMLButtonElement;
  const speedSelectEl = doc.getElementById('speedSelect') as HTMLSelectElement;

  titleEl.textContent = options.title;

  let closed = false;
  let isScrubbing = false;
  let currentIntro: ActiveIntroPrompt | null = options.initialIntro;
  let knownTrackSignature = '';
  const fontSizes: Array<{ key: 'sm' | 'md' | 'lg'; label: string }> = [
    { key: 'sm', label: 'Aa: S' },
    { key: 'md', label: 'Aa: M' },
    { key: 'lg', label: 'Aa: L' },
  ];
  let fontIdx = 1;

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

  // Control event bindings
  const sendCmd = (action: string, extra?: Record<string, unknown>) => {
    options.sendToEmbed({ type: 'PLAYPOOL_PLAYER_CMD', action, ...(extra || {}) });
  };

  playBtn.addEventListener('click', () => sendCmd('togglePlay'));
  videoEl.addEventListener('click', () => sendCmd('togglePlay'));
  rw10Btn.addEventListener('click', () => sendCmd('seekDelta', { delta: -10 }));
  fw10Btn.addEventListener('click', () => sendCmd('seekDelta', { delta: 10 }));
  jump85Btn.addEventListener('click', () => sendCmd('seekDelta', { delta: 85 }));

  skipIntroBtn.addEventListener('click', () => {
    sendCmd('skipIntro', { targetTime: currentIntro?.targetTime });
  });

  speedSelectEl.addEventListener('change', () => {
    const rate = Number(speedSelectEl.value);
    if (Number.isFinite(rate)) sendCmd('setSpeed', { rate });
  });

  subSelectEl.addEventListener('change', () => {
    sendCmd('selectSubtitleTrack', { trackId: subSelectEl.value });
  });

  fontSizeBtn.addEventListener('click', () => {
    fontIdx = (fontIdx + 1) % fontSizes.length;
    const next = fontSizes[fontIdx];
    fontSizeBtn.textContent = next.label;
    subTextEl.classList.remove('size-sm', 'size-md', 'size-lg');
    subTextEl.classList.add(`size-${next.key}`);
  });

  scrubBarEl.addEventListener('pointerdown', () => {
    isScrubbing = true;
  });
  scrubBarEl.addEventListener('input', () => {
    curTimeEl.textContent = formatTime(Number(scrubBarEl.value));
  });
  scrubBarEl.addEventListener('change', () => {
    const target = Number(scrubBarEl.value);
    isScrubbing = false;
    if (Number.isFinite(target)) sendCmd('seek', { time: target });
  });

  pipWin.addEventListener('keydown', (e: KeyboardEvent) => {
    if (e.code === 'Space') {
      e.preventDefault();
      sendCmd('togglePlay');
    } else if (e.code === 'ArrowLeft') {
      e.preventDefault();
      sendCmd('seekDelta', { delta: -10 });
    } else if (e.code === 'ArrowRight') {
      e.preventDefault();
      sendCmd('seekDelta', { delta: 10 });
    }
  });

  const renderState = (state: EmbedMediaState, intro: ActiveIntroPrompt | null) => {
    if (closed) return;
    currentIntro = intro;

    playBtn.textContent = state.paused ? 'Play' : 'Pause';
    stageEl.classList.toggle('paused', state.paused);

    if (state.duration > 0) {
      scrubBarEl.max = String(Math.floor(state.duration));
      durTimeEl.textContent = formatTime(state.duration);
    }
    if (!isScrubbing) {
      scrubBarEl.value = String(Math.floor(state.currentTime));
      curTimeEl.textContent = formatTime(state.currentTime);
    }

    const rateStr = String(state.playbackRate);
    if (speedSelectEl.value !== rateStr && Array.from(speedSelectEl.options).some((o) => o.value === rateStr)) {
      speedSelectEl.value = rateStr;
    }

    // Update subtitle overlay
    const sub = (state.subtitleText || '').trim();
    subTextEl.textContent = sub;
    subTextEl.classList.toggle('empty', sub.length === 0);

    // Sync extracted subtitle track list
    const sig = state.tracks.map((t) => `${t.id}:${t.label}`).join('|');
    if (sig !== knownTrackSignature) {
      knownTrackSignature = sig;
      const currentVal = state.activeTrackId || 'auto';
      subSelectEl.innerHTML = `<option value="auto">CC: Auto</option><option value="off">CC: Off</option>`;
      for (const tr of state.tracks) {
        const opt = doc.createElement('option');
        opt.value = tr.id;
        opt.textContent = `CC: ${tr.label}`;
        subSelectEl.appendChild(opt);
      }
      subSelectEl.value = currentVal;
    }

    // Show / hide Skip Intro pill
    if (intro) {
      skipIntroBtn.textContent = `${intro.label} ›`;
      skipIntroBtn.classList.remove('hidden');
    } else {
      skipIntroBtn.classList.add('hidden');
    }
  };

  const cleanup = () => {
    if (closed) return;
    closed = true;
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

  if (options.initialState) {
    renderState(options.initialState, options.initialIntro);
  }
  startReceiverPeer();

  // If video stream doesn't connect within 3.5s, update fallback text gracefully
  pipWin.setTimeout(() => {
    if (!closed && !videoEl.srcObject) {
      const t = fallbackEl.querySelector('.fallback-title');
      if (t) t.textContent = 'Subtitle & Remote PiP Active';
    }
  }, 3500);

  return {
    updateState: renderState,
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
