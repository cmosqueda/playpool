import { describe, expect, it } from 'vitest';
import { adjacentEpisode, filterEpisodes, isEpisodeOutro, paginateEpisodes, reachedEpisodeEnd, sortEpisodes } from '../episodes';
import type { SkipInterval } from '../documentPip';

const episodes = [
  { seasonNumber: 1, episodeNumber: 1, title: 'Première Nuit' },
  { seasonNumber: 1, episodeNumber: 10, title: 'A New Beginning' },
  { seasonNumber: 1, episodeNumber: 11, title: '1984' },
];

describe('filterEpisodes', () => {
  it.each(['1', '01', 'E01', 'Ep. 1', 'Episode 1', '#1'])('looks up %s by exact episode number', (query) => {
    expect(filterEpisodes(episodes, query)).toEqual([episodes[0]]);
  });

  it('matches part of a title across case, accents and spacing', () => {
    expect(filterEpisodes(episodes, '  PREMIERE   NUI  ')).toEqual([episodes[0]]);
  });

  it('keeps an exact numeric title searchable', () => {
    expect(filterEpisodes(episodes, '1984')).toEqual([episodes[2]]);
  });

  it('handles empty searches and searches with no matches', () => {
    expect(filterEpisodes(episodes, ' ')).toEqual(episodes);
    expect(filterEpisodes(episodes, 'Episode 2')).toEqual([]);
  });
});

describe('adjacentEpisode', () => {
  const media = {
    episodes: [episodes[2], episodes[0], episodes[1]],
    seasons: [
      { seasonNumber: 1, name: 'Season 1', episodeCount: 3 },
      { seasonNumber: 2, name: 'Season 2', episodeCount: 0 },
      { seasonNumber: 3, name: 'Season 3', episodeCount: 4 },
    ],
  };

  it('uses available episode numbers in order and skips gaps', () => {
    expect(adjacentEpisode(media, 1, 1, 'next')).toEqual({ season: 1, episode: 10 });
    expect(adjacentEpisode(media, 1, 11, 'previous')).toEqual({ season: 1, episode: 10 });
  });

  it('crosses to a populated season and stops at catalogue boundaries', () => {
    expect(adjacentEpisode(media, 1, 11, 'next')).toEqual({ season: 3, episode: null });
    expect(adjacentEpisode(media, 3, 1, 'previous')).toEqual({ season: 1, episode: null });
    expect(adjacentEpisode(media, 1, 1, 'previous')).toBeNull();
    expect(adjacentEpisode(media, 3, 4, 'next')).toBeNull();
  });
});

describe('reachedEpisodeEnd', () => {
  const end = { currentTime: 1499.8, duration: 1500 };

  it('detects normal progress into the end of an episode', () => {
    expect(reachedEpisodeEnd({ currentTime: 1497, duration: 1500 }, end)).toBe(true);
  });

  it('ignores the first sample, large seeks, short clips, and repeated final positions', () => {
    expect(reachedEpisodeEnd(null, end)).toBe(false);
    expect(reachedEpisodeEnd({ currentTime: 100, duration: 1500 }, end)).toBe(false);
    expect(reachedEpisodeEnd({ currentTime: 27, duration: 30 }, { currentTime: 30, duration: 30 })).toBe(false);
    expect(reachedEpisodeEnd(end, end)).toBe(false);
  });
});

describe('isEpisodeOutro', () => {
  const markers: SkipInterval[] = [
    { type: 'op', startTime: 15, endTime: 105 },
    { type: 'ed', startTime: 1200, endTime: 1290 },
  ];

  it('recognizes only the active ending interval', () => {
    expect(isEpisodeOutro(45, markers)).toBe(false);
    expect(isEpisodeOutro(1199, markers)).toBe(false);
    expect(isEpisodeOutro(1200, markers)).toBe(true);
    expect(isEpisodeOutro(1289, markers)).toBe(true);
    expect(isEpisodeOutro(1290, markers)).toBe(false);
  });

  it('accepts explicit provider outro prompts and ignores intro prompts', () => {
    expect(isEpisodeOutro(1200, [], { active: true, label: 'Skip Outro' })).toBe(true);
    expect(isEpisodeOutro(1200, [], { active: true, label: 'skip ED' })).toBe(true);
    expect(isEpisodeOutro(1200, [], { active: true, label: 'Skip Ending' })).toBe(true);
    expect(isEpisodeOutro(1200, [], { active: true, label: 'Skip End Credits' })).toBe(true);
    expect(isEpisodeOutro(1200, [], { active: true, label: 'Skip Intro' })).toBe(false);
    expect(isEpisodeOutro(1200, [], { active: false, label: 'Skip Outro' })).toBe(false);
    expect(isEpisodeOutro(0, [], { active: true, label: 'Skip Outro' })).toBe(false);
  });
});

describe('paginateEpisodes', () => {
  const season = Array.from({ length: 41 }, (_, index) => ({
    seasonNumber: 1,
    episodeNumber: index + 1,
    title: `Episode ${index + 1}`,
  }));

  it('keeps episode order and displays at most 20 results at a time', () => {
    expect(paginateEpisodes(season, 2)).toEqual({
      page: 2,
      pageCount: 3,
      items: season.slice(20, 40),
    });
  });

  it('keeps a page within the filtered results', () => {
    expect(paginateEpisodes(filterEpisodes(season, 'E41'), 3)).toEqual({
      page: 1,
      pageCount: 1,
      items: [season[40]],
    });
    expect(paginateEpisodes([], 2)).toEqual({ page: 1, pageCount: 1, items: [] });
  });

  it('puts the latest matching episodes on page one when sorted newest first', () => {
    const ordered = sortEpisodes(filterEpisodes(season, 'episode'), 'newest');
    expect(paginateEpisodes(ordered, 1).items.map((item) => item.episodeNumber)).toEqual(
      Array.from({ length: 20 }, (_, index) => 41 - index)
    );
    expect(paginateEpisodes(sortEpisodes(ordered, 'oldest'), 1).items).toEqual(season.slice(0, 20));
    expect(ordered[0].episodeNumber).toBe(41);
    expect(season[0].episodeNumber).toBe(1);
  });
});
