import Storage from 'expo-sqlite/kv-store';
import { useCallback, useEffect, useMemo, useRef } from 'react';
import { AppState } from 'react-native';
import type { Library } from '@/db/library';

export type ProgressStore = {
  read: () => number;
  write: (progressSeconds: number, durationSeconds: number) => void;
};
export type PlaybackTarget = { mediaId: string; season: number; episode: number } | null;

export const FINISHED_MARGIN_SECONDS = 10;
const SAVE_INTERVAL_MS = 5_000;

/** Title playback is stored in the library; a standalone stream keeps a position in the key-value store. */
export function useProgressStore(library: Library, target: PlaybackTarget, streamId?: string): ProgressStore {
  return useMemo<ProgressStore>(() => {
    if (target) {
      return {
        read: () => library.getPosition(target)?.progressSeconds ?? 0,
        write: (progressSeconds, durationSeconds) => library.saveProgress({
          ...target,
          audio: library.getPreferences().preferredAudio,
          provider: streamId ? 'hls' : 'vidlink',
          progressSeconds,
          durationSeconds,
        }),
      };
    }
    const key = `playpool:stream-position:${streamId ?? 'none'}`;
    return {
      read: () => {
        const value = Number(Storage.getItemSync(key));
        return Number.isFinite(value) && value > 0 ? value : 0;
      },
      write: (progressSeconds) => {
        if (progressSeconds > 0) Storage.setItemSync(key, String(progressSeconds));
        else Storage.removeItemSync(key);
      },
    };
  }, [library, target, streamId]);
}

/** The database is closed while the app reloads or shuts down; a save at that moment is expected to fail quietly. */
function isClosedDatabase(cause: unknown): boolean {
  const code = (cause as { code?: unknown } | null)?.code;
  return code === 'ERR_ACCESS_CLOSED_RESOURCE' || /closed resource/i.test(String((cause as Error | null)?.message ?? ''));
}

/** Throttled progress saving: every 5 s, when backgrounded, and when the screen closes. */
export function useProgress(store: ProgressStore) {
  const last = useRef({ time: 0, duration: 0 });
  const lastSaved = useRef(0);

  const persist = useCallback(() => {
    const { time, duration } = last.current;
    if (!(duration > 0) || !Number.isFinite(time) || time < 1) return;
    try {
      store.write(time >= duration - FINISHED_MARGIN_SECONDS ? 0 : Math.floor(Math.min(time, duration)), duration);
    } catch (cause) {
      if (!isClosedDatabase(cause)) console.warn('Could not save playback progress', cause);
    }
  }, [store]);

  const report = useCallback((time: number, duration: number) => {
    last.current = { time, duration };
    if (Date.now() - lastSaved.current >= SAVE_INTERVAL_MS) {
      lastSaved.current = Date.now();
      persist();
    }
  }, [persist]);

  /** Playback finished: reset the saved position so the next play starts over. */
  const finish = useCallback(() => {
    try {
      if (last.current.duration > 0) store.write(0, last.current.duration);
    } catch (cause) {
      if (!isClosedDatabase(cause)) console.warn('Could not reset playback progress', cause);
    }
    last.current.time = 0;
  }, [store]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => { if (state !== 'active') persist(); });
    return () => { sub.remove(); persist(); };
  }, [persist]);

  return { last, report, persist, finish };
}

export function formatTime(seconds: number) {
  const total = Math.max(0, Math.floor(Number.isFinite(seconds) ? seconds : 0));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = String(total % 60).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
}
