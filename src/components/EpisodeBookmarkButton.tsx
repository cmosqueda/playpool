import type { EpisodeItem, MediaDetail } from '@shared/types';
import { toggleSavedEpisode } from '@/lib/storage';
import { toast } from '@/lib/toast';
import { BookmarkButton } from './BookmarkButton';

interface EpisodeBookmarkButtonProps {
  media: MediaDetail;
  routeId: string;
  item: EpisodeItem;
  season: number;
  saved: boolean;
  toolbar?: boolean;
}

export function EpisodeBookmarkButton({ media, routeId, item, season, saved, toolbar }: EpisodeBookmarkButtonProps) {
  const label = saved ? `Remove episode ${item.episodeNumber} from Library` : `Save episode ${item.episodeNumber} to Library`;

  const toggle = async () => {
    const isSaved = await toggleSavedEpisode({
      mediaId: media.id,
      mediaType: media.mediaType,
      externalId: routeId,
      mediaTitle: media.title,
      season,
      episode: item.episodeNumber,
      title: item.title || `Episode ${item.episodeNumber}`,
      thumbnailUrl: item.stillUrl ?? media.backdropUrl ?? media.posterUrl,
    });
    if (isSaved) toast.success('Episode saved to Library');
    else toast.info('Episode removed from Library');
  };

  return <BookmarkButton saved={saved} label={label} onToggle={toggle} toolbar={toolbar} />;
}
