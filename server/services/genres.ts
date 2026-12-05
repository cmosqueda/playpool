/** Lowercases and strips punctuation/spaces so "Sci-Fi", "sci fi" and "SciFi" compare equal. */
export function normalizeGenre(raw: string): string {
  return raw.toLowerCase().replace(/[^a-z0-9]/g, '');
}

/**
 * TMDB TV uses compound genres ("Action & Adventure", "Sci-Fi & Fantasy"). Each component
 * is treated as its own genre, so filtering by "Adventure" finds those shows, while
 * unrelated names that merely contain the text (e.g. "Adventure Time") never match.
 */
export function genreComponents(genre: string): string[] {
  return genre
    .split(/\s*&\s*/)
    .map(normalizeGenre)
    .filter(Boolean);
}

export function matchesGenre(genres: string[], target: string): boolean {
  const wanted = normalizeGenre(target);
  if (!wanted) return true;
  return genres.some((g) => genreComponents(g).includes(wanted));
}
