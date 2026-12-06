const TMDB_POSTER_SMALL = '/t/p/w500/';
const TMDB_POSTER_LARGE = '/t/p/w780/';

/** Poster art is stored at w500; full-screen portrait heroes need the next TMDB size to stay sharp. */
export function sharpenPoster(url: string | null | undefined): string | undefined {
  if (!url) return undefined;
  return url.includes(TMDB_POSTER_SMALL) ? url.replace(TMDB_POSTER_SMALL, TMDB_POSTER_LARGE) : url;
}
