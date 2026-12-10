import type { EpisodeItem, MediaDetail } from '@shared/types';

export type EpisodeOrder = 'oldest' | 'newest';
export type EpisodeFilter = 'all' | 'bookmarked' | 'unwatched' | 'progress' | 'watched';

export const EPISODES_PER_CHUNK = 20;

export const episodeKey = (season: number, episode: number) => `${season}:${episode}`;

export function sortEpisodes(episodes: EpisodeItem[], order: EpisodeOrder): EpisodeItem[] {
  const direction = order === 'oldest' ? 1 : -1;
  return [...episodes].sort((a, b) => direction * (a.episodeNumber - b.episodeNumber));
}

const normalize = (text: string) => text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim();

/** Matches an episode number ("12", "ep 12", "#12") or part of the title. */
export function searchEpisodes(episodes: EpisodeItem[], query: string): EpisodeItem[] {
  const text = normalize(query);
  if (!text) return episodes;
  const number = /^(?:(?:episode|ep|e)\.?\s*|#\s*)?(\d+)$/.exec(text);
  if (number) {
    const n = Number(number[1]);
    return episodes.filter((e) => e.episodeNumber === n || normalize(e.title) === text);
  }
  return episodes.filter((e) => normalize(e.title).includes(text));
}

export type EpisodeProgress = { progressSeconds: number; durationSeconds: number };

export function filterEpisodes(
  episodes: EpisodeItem[],
  filter: EpisodeFilter,
  bookmarked: ReadonlySet<string>,
  progress: ReadonlyMap<string, EpisodeProgress>,
): EpisodeItem[] {
  if (filter === 'all') return episodes;
  return episodes.filter((e) => {
    const key = episodeKey(e.seasonNumber, e.episodeNumber);
    const p = progress.get(key);
    const watched = !!p && p.durationSeconds > 0 && p.progressSeconds / p.durationSeconds >= 0.9;
    const started = !!p && p.progressSeconds > 0 && !watched;
    if (filter === 'bookmarked') return bookmarked.has(key);
    if (filter === 'watched') return watched;
    if (filter === 'progress') return started;
    return !watched && !started;
  });
}

/** Previous or next episode, crossing into the neighbouring season when needed. */
export function adjacentEpisode(
  media: Pick<MediaDetail, 'episodes' | 'seasons'>,
  season: number,
  episode: number,
  direction: 'previous' | 'next',
): { season: number; episode: number | null } | null {
  const next = direction === 'next';
  const inSeason = sortEpisodes(media.episodes.filter((e) => e.seasonNumber === season), next ? 'oldest' : 'newest');
  const neighbor = inSeason.find((e) => (next ? e.episodeNumber > episode : e.episodeNumber < episode));
  if (neighbor) return { season, episode: neighbor.episodeNumber };
  const seasons = media.seasons
    .filter((s) => s.episodeCount > 0 && (next ? s.seasonNumber > season : s.seasonNumber < season))
    .map((s) => s.seasonNumber);
  if (!seasons.length) return null;
  return { season: next ? Math.min(...seasons) : Math.max(...seasons), episode: null };
}
