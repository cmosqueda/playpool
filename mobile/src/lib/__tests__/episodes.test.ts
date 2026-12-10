import { describe, expect, it } from 'vitest';
import type { EpisodeItem } from '../../../../shared/types';
import { filterEpisodes, searchEpisodes, sortEpisodes } from '../episodes';

const ep = (n: number, title: string): EpisodeItem => ({ seasonNumber: 1, episodeNumber: n, title });
const list = [ep(1, 'Pilot'), ep(2, 'Café Noir'), ep(10, 'Finale')];

describe('episode helpers', () => {
  it('searches by number and by accent-insensitive title', () => {
    expect(searchEpisodes(list, 'ep 2').map((e) => e.episodeNumber)).toEqual([2]);
    expect(searchEpisodes(list, 'cafe').map((e) => e.episodeNumber)).toEqual([2]);
    expect(searchEpisodes(list, '')).toHaveLength(3);
  });
  it('sorts both ways without mutating', () => {
    expect(sortEpisodes(list, 'newest').map((e) => e.episodeNumber)).toEqual([10, 2, 1]);
    expect(list[0].episodeNumber).toBe(1);
  });
  it('filters by bookmark and progress', () => {
    const progress = new Map([['1:1', { progressSeconds: 95, durationSeconds: 100 }], ['1:2', { progressSeconds: 30, durationSeconds: 100 }]]);
    expect(filterEpisodes(list, 'watched', new Set(), progress).map((e) => e.episodeNumber)).toEqual([1]);
    expect(filterEpisodes(list, 'progress', new Set(), progress).map((e) => e.episodeNumber)).toEqual([2]);
    expect(filterEpisodes(list, 'unwatched', new Set(), progress).map((e) => e.episodeNumber)).toEqual([10]);
    expect(filterEpisodes(list, 'bookmarked', new Set(['1:10']), progress).map((e) => e.episodeNumber)).toEqual([10]);
  });
});
