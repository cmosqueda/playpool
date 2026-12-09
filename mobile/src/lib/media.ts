import type { MediaItem, MediaType } from '@shared/types';

export const mediaLabels: Record<MediaType, string> = {
  movie: 'Movie',
  tv: 'TV series',
  anime: 'Anime',
};

export function mediaCaption(media: Pick<MediaItem, 'mediaType' | 'releaseYear' | 'rating'>) {
  return [
    mediaLabels[media.mediaType],
    media.releaseYear,
    media.rating && media.rating > 0 ? `${media.rating.toFixed(1)}/10` : null,
  ].filter(Boolean).join(' · ');
}
