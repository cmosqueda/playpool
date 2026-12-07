import type { EpisodeItem, MediaDetail } from '@shared/types';
import type { EmbedMediaState } from './adShieldClient';
import type { SkipInterval } from './documentPip';

export const EPISODES_PER_PAGE = 20;
export type EpisodeOrder = 'oldest' | 'newest';
export type EpisodeDirection = 'previous' | 'next';
export type AdjacentEpisode = { season: number; episode: number | null };

export function episodeKey(season: number, episode: number): string {
  return `${season}:${episode}`;
}

export function sortEpisodes(episodes: EpisodeItem[], order: EpisodeOrder): EpisodeItem[] {
  const direction = order === 'oldest' ? 1 : -1;
  return [...episodes].sort((a, b) => direction * (a.episodeNumber - b.episodeNumber));
}

export function adjacentEpisode(
  media: Pick<MediaDetail, 'episodes' | 'seasons'>,
  season: number,
  episode: number,
  direction: EpisodeDirection,
): AdjacentEpisode | null {
  const next = direction === 'next';
  const episodes = sortEpisodes(media.episodes.filter((item) => item.seasonNumber === season), next ? 'oldest' : 'newest');
  const neighbor = episodes.find((item) => next ? item.episodeNumber > episode : item.episodeNumber < episode);
  if (neighbor) return { season, episode: neighbor.episodeNumber };

  const availableSeasons = media.seasons
    .filter((item) => item.episodeCount > 0 && (next ? item.seasonNumber > season : item.seasonNumber < season))
    .map((item) => item.seasonNumber);
  if (!availableSeasons.length) return null;
  return { season: next ? Math.min(...availableSeasons) : Math.max(...availableSeasons), episode: null };
}

export interface PlaybackPosition {
  currentTime: number;
  duration: number;
}

export function isEpisodeOutro(
  currentTime: number,
  intervals: readonly SkipInterval[],
  providerMarker?: EmbedMediaState['domSkipIntro'],
): boolean {
  if (!Number.isFinite(currentTime) || currentTime <= 0) return false;
  if (providerMarker?.active && /^skip\s*(outro|ed|ending|(?:end(?:ing)?\s+)?credits)$/i.test(providerMarker.label.trim())) {
    return true;
  }
  return intervals.some(({ type, startTime, endTime }) =>
    type === 'ed' && currentTime >= startTime && currentTime < endTime
  );
}

export function reachedEpisodeEnd(previous: PlaybackPosition | null, current: PlaybackPosition): boolean {
  if (!previous || !Number.isFinite(current.duration) || current.duration < 60) return false;
  const remaining = current.duration - current.currentTime;
  const previousRemaining = previous.duration - previous.currentTime;
  const elapsed = current.currentTime - previous.currentTime;
  return Math.abs(current.duration - previous.duration) <= 1 &&
    previousRemaining > 0.5 && remaining >= -0.5 && remaining <= 0.5 &&
    elapsed > 0 && elapsed <= 8;
}

function normalize(text: string): string {
  return text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim();
}

export function filterEpisodes(episodes: EpisodeItem[], query: string): EpisodeItem[] {
  const text = normalize(query);
  if (!text) return episodes;

  const number = /^(?:(?:episode|ep|e)\.?\s*|#\s*)?(\d+)$/.exec(text);
  if (number) {
    const episodeNumber = Number(number[1]);
    return episodes.filter((episode) =>
      episode.episodeNumber === episodeNumber || normalize(episode.title) === text
    );
  }

  return episodes.filter((episode) => normalize(episode.title).includes(text));
}

export function paginateEpisodes(episodes: EpisodeItem[], requestedPage: number) {
  const pageCount = Math.max(1, Math.ceil(episodes.length / EPISODES_PER_PAGE));
  const page = Math.min(pageCount, Math.max(1, requestedPage));
  const start = (page - 1) * EPISODES_PER_PAGE;
  return { page, pageCount, items: episodes.slice(start, start + EPISODES_PER_PAGE) };
}
