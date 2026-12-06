export type MediaType = 'movie' | 'tv' | 'anime';
export type CatalogSource = 'tmdb' | 'anilist' | 'neon' | 'mock';
export type AudioTrack = 'sub' | 'dub';
export type EmbedProviderId =
  | 'vidlink'
  | 'vidlink_anime'
  | 'vidfast'
  | 'vidcore'
  | 'megaplay'
  | 'cinesrc'
  | 'twoembed'
  | 'vidsrcme'
  | 'vidsrcto'
  | 'vidsrcsh';
export type AdShieldMode = 'strict' | 'balanced';

export interface MediaItem {
  id: string;
  externalId: string;
  source: CatalogSource;
  mediaType: MediaType;
  title: string;
  originalTitle?: string | null;
  overview: string;
  posterUrl: string | null;
  backdropUrl: string | null;
  releaseYear: number | null;
  rating: number | null;
  genres: string[];
  popularity: number;
  tmdbId?: number | null;
  malId?: number | null;
  anilistId?: number | null;
  imdbId?: string | null;
  seasonsCount?: number | null;
  episodesCount?: number | null;
  status?: string | null;
  hasDub?: boolean;
  hlsUrl?: string | null;
  format?: string | null;
}

export interface EpisodeItem {
  episodeNumber: number;
  seasonNumber: number;
  title: string;
  overview?: string | null;
  stillUrl?: string | null;
  airDate?: string | null;
  durationMinutes?: number | null;
}

export interface SeasonSummary {
  seasonNumber: number;
  name: string;
  episodeCount: number;
  airDate?: string | null;
}

export interface CastMember {
  id: string;
  name: string;
  role: string;
  profileUrl: string | null;
  sublabel?: string | null;
}

export interface TrailerInfo {
  site: 'youtube';
  /** 11-character YouTube video id */
  key: string;
}

export interface MediaDetail extends MediaItem {
  trailer?: TrailerInfo | null;
  seasons: SeasonSummary[];
  episodes: EpisodeItem[];
  studios?: string[];
  director?: string | null;
  cast?: CastMember[];
  nextAiringEpisode?: {
    episode: number;
    airingAt: number;
  } | null;
}

export interface ResolvedProvider {
  id: EmbedProviderId;
  name: string;
  domain: string;
  embedUrl: string | null;
  available: boolean;
  reason?: string;
  supportsSubDub: boolean;
  supportsProgressPostMessage: boolean;
  sandboxCompatible: boolean;
  adPressure: 'low' | 'medium' | 'high';
  recommendedShieldMode: AdShieldMode;
  notes: string;
}

export interface ProviderResolveResponse {
  mediaType: MediaType;
  externalId: string;
  season: number;
  episode: number;
  audio: AudioTrack;
  providers: ResolvedProvider[];
  /** Anime only: a source verified to have this episode, so the player can start there. */
  recommendedProviderId?: EmbedProviderId | null;
  hlsStreamUrl: string | null;
  securityPolicy: {
    allowedEmbedOrigins: string[];
    sandboxStrictTokens: string;
    recommendedMode: AdShieldMode;
  };
}

export interface SubtitleOption {
  id: string;
  label: string;
  url: string;
  format: string;
  language: string;
  hearingImpaired: boolean;
}

export interface SubtitleSearchResponse {
  /** False until the server has a subtitle-search API key. */
  configured: boolean;
  items: SubtitleOption[];
}

export interface HlsStreamItem {
  id: string;
  title: string;
  description: string;
  streamUrl: string;
  posterUrl: string | null;
  category: 'demo' | 'custom';
  durationLabel?: string;
  tags: string[];
}

export interface CatalogResponse {
  items: MediaItem[];
  page: number;
  hasNextPage: boolean;
  totalEstimated: number;
  dataSource: 'neon+live' | 'live' | 'neon' | 'mock';
  notice?: string;
}

export interface HealthResponse {
  status: 'ok';
  timestamp: string;
  services: {
    neonDb: { connected: boolean; mode: 'postgresql' | 'fallback' };
    tmdb: { configured: boolean; mode: 'live' | 'mock' };
    anilist: { configured: boolean; mode: 'live' };
  };
  security: {
    allowedEmbedOrigins: string[];
    cspEnabled: boolean;
    referrerPolicy: string;
    sandboxStrictTokens: string;
  };
}

export type SearchMatchReason = 'prefix' | 'fuzzy' | 'fulltext' | 'semantic' | 'live';

export interface SearchSuggestionItem extends MediaItem {
  matchReason: SearchMatchReason;
  score: number;
}

export interface SearchSuggestResponse {
  query: string;
  suggestions: SearchSuggestionItem[];
  completion: string | null;
  engine: 'neon-hybrid+live' | 'neon-hybrid' | 'live' | 'fallback';
  tookMs: number;
}

export interface ProviderReachabilityItem {
  id: EmbedProviderId;
  name: string;
  domain: string;
  status: 'online' | 'degraded' | 'offline';
  reachable: boolean;
  httpStatus: number | null;
  latencyMs: number | null;
  checkedAt: string;
}

export interface ProviderStatusResponse {
  checkedAt: string;
  providers: ProviderReachabilityItem[];
}
