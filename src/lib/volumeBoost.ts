import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';

export const MIN_BOOST = 1;
export const MAX_BOOST = 2;
export const BOOST_PRESETS = [1, 1.25, 1.5, 1.75, 2] as const;

/**
 * idle        no boost requested
 * applied     boost is active
 * blocked     the browser would not start audio processing yet (needs a click/tap on the player)
 * unsupported the media source cannot be routed through WebAudio without going silent
 * no-video    nothing to boost yet
 */
export type BoostStatus = 'idle' | 'applied' | 'blocked' | 'unsupported' | 'no-video';

const STORAGE_KEY = 'playpool:volume-boost:v1';

export function clampBoost(value: number): number {
  if (!Number.isFinite(value)) return MIN_BOOST;
  return Math.min(MAX_BOOST, Math.max(MIN_BOOST, Math.round(value * 100) / 100));
}

export function getSavedBoost(): number {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw === null ? MIN_BOOST : clampBoost(Number(raw));
  } catch {
    return MIN_BOOST;
  }
}

export function saveBoost(value: number): void {
  try {
    localStorage.setItem(STORAGE_KEY, String(clampBoost(value)));
  } catch {
    // storage unavailable
  }
}

export function formatBoost(value: number): string {
  return `${Math.round(value * 100)}%`;
}

/**
 * A media element routed through createMediaElementSource outputs SILENCE if its data is
 * cross-origin without CORS. blob: (MSE / hls.js), same-origin and MediaStream sources are safe.
 */
export function isBoostSafeMedia(video: HTMLMediaElement): boolean {
  if (video.srcObject) return true;
  const src = video.currentSrc || video.src;
  if (!src) return false;
  if (src.startsWith('blob:')) return true;
  try {
    return new URL(src, window.location.href).origin === window.location.origin;
  } catch {
    return false;
  }
}

/**
 * Exactly linear up to 0.7 full-scale, then a smooth tanh knee: boosted peaks are rounded off
 * instead of hard-clipping, and the gain percentage stays accurate (a compressor node would add
 * automatic makeup gain and make the slider lie).
 */
function makeSoftClipCurve(): Float32Array<ArrayBuffer> {
  const n = 2048;
  const t = 0.7;
  const curve = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1)) * 2 - 1;
    const a = Math.abs(x);
    const y = a <= t ? a : t + (1 - t) * Math.tanh((a - t) / (1 - t));
    curve[i] = x < 0 ? -y : y;
  }
  return curve;
}

interface BoostGraph {
  gain: GainNode;
}

const delay = (ms: number) => new Promise<void>((resolve) => window.setTimeout(resolve, ms));

/**
 * element -> gain (up to 200%) -> soft clip -> speakers.
 * An element can only ever be attached to one context, so the graph lives for the element's lifetime.
 */
class VideoBoostEngine {
  private ctx: AudioContext | null = null;
  private graphs = new WeakMap<HTMLMediaElement, BoostGraph>();

  async apply(video: HTMLMediaElement, value: number): Promise<BoostStatus> {
    const target = clampBoost(value);
    let graph = this.graphs.get(video);

    if (!graph) {
      // Never hook the element unless a boost is actually requested.
      if (target <= MIN_BOOST) return 'idle';
      if (!isBoostSafeMedia(video)) return 'unsupported';

      const Ctor =
        window.AudioContext ??
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return 'unsupported';

      this.ctx ??= new Ctor();
      const ctx = this.ctx;
      if (ctx.state !== 'running') {
        await Promise.race([ctx.resume().catch(() => undefined), delay(1200)]);
      }
      // Hooking while suspended would mute the player, so refuse and let the user retry.
      if (ctx.state !== 'running') return 'blocked';

      try {
        const source = ctx.createMediaElementSource(video);
        const gain = ctx.createGain();
        const softClip = ctx.createWaveShaper();
        softClip.curve = makeSoftClipCurve();
        softClip.oversample = '2x';
        source.connect(gain);
        gain.connect(softClip);
        softClip.connect(ctx.destination);
        graph = { gain };
        this.graphs.set(video, graph);
      } catch {
        return 'unsupported';
      }
    }

    const ctx = this.ctx;
    if (!ctx) return 'unsupported';
    if (ctx.state === 'suspended') void ctx.resume().catch(() => undefined);
    graph.gain.gain.setTargetAtTime(target, ctx.currentTime, 0.03);
    return target > MIN_BOOST ? 'applied' : 'idle';
  }
}

const sharedEngine = new VideoBoostEngine();

/** Volume boost for a same-origin <video> we own (the HLS player). */
export function useVideoBoost(videoRef: RefObject<HTMLVideoElement | null>, sourceKey: string) {
  const [value, setValue] = useState<number>(getSavedBoost);
  const [status, setStatus] = useState<BoostStatus>('idle');
  const valueRef = useRef(value);

  const applyNow = useCallback(async () => {
    const video = videoRef.current;
    if (!video) {
      setStatus('no-video');
      return;
    }
    setStatus(await sharedEngine.apply(video, valueRef.current));
  }, [videoRef]);

  const update = useCallback(
    (next: number) => {
      const clamped = clampBoost(next);
      valueRef.current = clamped;
      setValue(clamped);
      saveBoost(clamped);
      void applyNow();
    },
    [applyNow]
  );

  // A saved boost applies once playback starts (that tap/click also unlocks audio processing).
  useEffect(() => {
    const video = videoRef.current;
    if (!video || !sourceKey) return;
    const reapply = () => {
      if (valueRef.current > MIN_BOOST) void applyNow();
    };
    video.addEventListener('play', reapply);
    video.addEventListener('loadedmetadata', reapply);
    reapply();
    return () => {
      video.removeEventListener('play', reapply);
      video.removeEventListener('loadedmetadata', reapply);
    };
  }, [videoRef, sourceKey, applyNow]);

  return { value, status, setValue: update };
}
