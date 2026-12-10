import { useQuery } from '@tanstack/react-query';
import Storage from 'expo-sqlite/kv-store';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { MediaType } from '@shared/types';
import { fetchSubtitleFileText, fetchSubtitleOptions } from './api';
import { parseSubtitleFile, type SubCue } from './subtitles';

const LANG_KEY = 'playpool:subtitle-lang';

function savedLang(): string {
  try {
    const value = Storage.getItemSync(LANG_KEY);
    return value && /^[a-z]{2,3}$/.test(value) ? value : 'en';
  } catch {
    return 'en';
  }
}

/** Online subtitle tracks for a title/episode: search, load one, then look up the line for a playback time. */
export function useSubtitles({ type, tmdbId, season, episode, enabled }: {
  type: MediaType;
  tmdbId?: number | null;
  season: number;
  episode: number;
  /** Only search once the picker has been opened. */
  enabled: boolean;
}) {
  const [lang, setLangState] = useState(savedLang);
  const [active, setActive] = useState('off');
  const [loadingId, setLoadingId] = useState('');
  const [error, setError] = useState('');
  const [offset, setOffset] = useState(0);
  const cues = useRef<SubCue[]>([]);
  const [hasCues, setHasCues] = useState(false);
  const request = useRef(0);

  const search = useQuery({
    queryKey: ['playback', 'subtitles', type, tmdbId, season, episode, lang],
    queryFn: ({ signal }) => fetchSubtitleOptions({ tmdbId: tmdbId as number, type, season, episode, lang }, signal),
    enabled: enabled && !!tmdbId,
    staleTime: 10 * 60_000,
    retry: 1,
  });

  const setLang = useCallback((code: string) => {
    setLangState(code);
    try { Storage.setItemSync(LANG_KEY, code); } catch { /* session only */ }
  }, []);

  const select = useCallback(async (id: string) => {
    const mine = ++request.current;
    setError('');
    if (id === 'off') {
      cues.current = [];
      setHasCues(false);
      setActive('off');
      return;
    }
    const item = search.data?.items.find((o) => o.id === id);
    if (!item) return;
    setLoadingId(id);
    try {
      const parsed = parseSubtitleFile(await fetchSubtitleFileText(item.url));
      if (mine !== request.current) return;
      if (!parsed.length) throw new Error('That subtitle file had no readable lines. Try another track.');
      cues.current = parsed;
      setHasCues(true);
      setActive(id);
    } catch (e) {
      if (mine === request.current) setError(e instanceof Error ? e.message : 'Could not load that subtitle.');
    } finally {
      if (mine === request.current) setLoadingId('');
    }
  }, [search.data]);

  // A different episode needs its own track.
  useEffect(() => {
    request.current++;
    cues.current = [];
    setHasCues(false);
    setActive('off');
    setError('');
  }, [season, episode, tmdbId]);

  const textAt = useCallback((time: number): string => {
    const list = cues.current;
    if (!list.length) return '';
    const t = time - offset;
    const lines: string[] = [];
    for (const cue of list) {
      if (cue.start > t) break;
      if (t < cue.end) lines.push(cue.text);
    }
    return lines.join('\n');
  }, [offset]);

  return {
    lang, setLang, active, select, loadingId, offset,
    nudge: (delta: number) => setOffset((o) => Math.round((o + delta) * 10) / 10),
    options: search.data?.items ?? [],
    configured: search.data?.configured ?? true,
    loading: search.isFetching,
    error: error || (!tmdbId ? 'Subtitles aren’t available for this title.' : search.isError ? search.error.message : ''),
    hasCues,
    textAt,
  };
}
