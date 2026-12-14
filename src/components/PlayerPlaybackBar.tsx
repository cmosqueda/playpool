import { useId } from 'react';
import { LockKeyhole, LockKeyholeOpen, SkipBack, SkipForward } from 'lucide-react';
import type { EpisodeItem } from '@shared/types';
import type { AdjacentEpisode } from '@/lib/episodes';

interface EpisodeControls {
  previous: AdjacentEpisode | null;
  next: AdjacentEpisode | null;
  episodes: EpisodeItem[];
  showSeason: boolean;
  busy: boolean;
  autoNext: boolean;
  onAutoNextChange: (enabled: boolean) => void;
  onPrevious: () => void;
  onNext: () => void;
}

interface PlayerPlaybackBarProps {
  episodeControls?: EpisodeControls;
  videoLocked: boolean;
  onVideoLockChange: (locked: boolean) => void;
}

const barClassName = 'h-[var(--pp-player-bar-height)] border-t border-(--c-primary)/10 bg-linear-to-b from-(--c-ink) to-(--c-ink-deep) pr-[max(0.5rem,env(safe-area-inset-right))] pb-[var(--pp-player-bar-inset)] pl-[max(0.5rem,env(safe-area-inset-left))] sm:pr-[max(1.25rem,env(safe-area-inset-right))] sm:pl-[max(1.25rem,env(safe-area-inset-left))]';

interface EpisodeStepProps {
  direction: 'previous' | 'next';
  destination: AdjacentEpisode | null;
  episodes: EpisodeItem[];
  showSeason: boolean;
  busy: boolean;
  onClick: () => void;
}

function EpisodeStep({ direction, destination, episodes, showSeason, busy, onClick }: EpisodeStepProps) {
  const descriptionId = useId();
  const isNext = direction === 'next';
  const label = isNext ? 'Next' : 'Previous';
  const Icon = isNext ? SkipForward : SkipBack;
  const targetTitle = destination && episodes.find(
    (item) => item.seasonNumber === destination.season && item.episodeNumber === destination.episode,
  )?.title;
  const compactLabel = destination && (destination.episode === null ? `S${destination.season}` : `E${destination.episode}`);
  const targetLabel = destination && (destination.episode === null
    ? `Season ${destination.season}`
    : showSeason ? `S${destination.season} E${destination.episode}` : `Episode ${destination.episode}`);
  const description = targetLabel && (targetTitle ? `${targetLabel} · ${targetTitle}` : targetLabel);

  return (
    <button
      type="button"
      aria-label={`${label} episode`}
      aria-describedby={description ? descriptionId : undefined}
      title={description || undefined}
      disabled={busy || !destination}
      onClick={onClick}
      className={`hig-press flex h-11 w-full min-w-0 max-w-[15rem] items-center gap-1 rounded-xl border px-1.5 text-left text-white transition-colors disabled:opacity-40 sm:h-12 sm:gap-2 sm:px-2 ${
        isNext
          ? 'justify-self-end border-(--c-primary)/35 bg-(--c-primary)/15 enabled:hover:border-(--c-primary)/60 enabled:hover:bg-(--c-primary)/25'
          : 'justify-self-start border-white/10 bg-white/[0.045] enabled:hover:border-white/20 enabled:hover:bg-white/[0.085]'
      } ${description ? '' : 'max-[359px]:justify-center'}`}
    >
      <span aria-hidden="true" className={`grid size-6 shrink-0 place-items-center rounded-lg sm:size-8 ${
        isNext ? 'order-last bg-(--c-primary)/15 text-(--c-accent-soft)' : 'bg-white/[0.06] text-(--c-label)'
      }`}>
        <Icon className="size-3.5 sm:size-4" />
      </span>
      <span className={`min-w-0 flex-1 ${isNext ? 'text-right' : ''} ${description ? '' : 'max-[359px]:hidden'}`}>
        <span aria-hidden="true" className="block truncate text-[12px] leading-tight font-semibold max-[359px]:hidden sm:text-[13px]">
          {label}
        </span>
        {description && (
          <>
            <span id={descriptionId} className="sr-only">{description}</span>
            <span aria-hidden="true" className="hidden truncate text-[11px] leading-tight text-slate-300/90 min-[360px]:block">
              {targetLabel}
              {targetTitle && <span className="hidden sm:inline"> · {targetTitle}</span>}
            </span>
            <span aria-hidden="true" className="block truncate text-[12px] font-semibold min-[360px]:hidden">
              {compactLabel}
            </span>
          </>
        )}
      </span>
    </button>
  );
}

export function PlayerPlaybackBar({ episodeControls, videoLocked, onVideoLockChange }: PlayerPlaybackBarProps) {
  const LockIcon = videoLocked ? LockKeyhole : LockKeyholeOpen;
  const lockAction = videoLocked ? 'Unlock' : 'Lock';
  const lockButton = (
    <button
      type="button"
      aria-label="Lock video controls"
      aria-pressed={videoLocked}
      title={`${lockAction} video controls`}
      onClick={() => onVideoLockChange(!videoLocked)}
      className={`hig-press inline-flex h-11 min-w-11 shrink-0 items-center justify-center gap-1.5 rounded-[10px] px-2 text-[12px] font-semibold transition-colors sm:px-3 ${
        videoLocked ? 'bg-(--c-primary)/15 text-(--c-accent-soft) hover:bg-(--c-primary)/25' : 'text-(--c-label) hover:bg-white/[0.09]'
      }`}
    >
      <LockIcon aria-hidden="true" className="size-4" />
      <span className={episodeControls ? 'hidden sm:inline' : ''}>
        {lockAction}{!episodeControls && ' video'}
      </span>
    </button>
  );

  if (!episodeControls) {
    return (
      <nav aria-label="Player playback controls" className={barClassName}>
        <div className="mx-auto flex h-full max-w-[54rem] items-center justify-end">
          <div className="rounded-xl border border-white/10 bg-white/[0.04]">{lockButton}</div>
        </div>
      </nav>
    );
  }

  const { previous, next, episodes, showSeason, busy, autoNext, onAutoNextChange, onPrevious, onNext } = episodeControls;
  return (
    <nav
      aria-label="Episode playback controls"
      aria-busy={busy}
      className={barClassName}
    >
      <div className="mx-auto grid h-full max-w-[54rem] grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-1 sm:gap-3">
        <EpisodeStep direction="previous" destination={previous} episodes={episodes} showSeason={showSeason} busy={busy} onClick={onPrevious} />
        <div className="flex items-center gap-0.5 rounded-[14px] border border-white/10 bg-black/20 p-0.5">
          <button
            type="button"
            role="switch"
            aria-label="Auto-next"
            aria-checked={autoNext}
            onClick={() => onAutoNextChange(!autoNext)}
            className={`hig-press inline-flex h-11 items-center gap-1 rounded-[10px] px-1.5 text-[12px] whitespace-nowrap transition-colors sm:gap-2 sm:px-3 sm:text-[13px] ${
              autoNext
                ? 'bg-(--c-primary)/10 font-semibold text-(--c-accent-soft) hover:bg-(--c-primary)/15'
                : 'font-medium text-(--c-label) hover:bg-white/[0.08]'
            }`}
          >
            Auto-next
            <span aria-hidden="true" className={`flex h-[18px] w-8 shrink-0 items-center rounded-full border p-0.5 transition-colors ${
              autoNext ? 'border-(--c-primary)/30 bg-(--c-primary)' : 'border-white/10 bg-slate-600/55'
            }`}>
              <span className={`size-3 shrink-0 rounded-full bg-white shadow-sm transition-transform ${autoNext ? 'translate-x-3.5' : ''}`} />
            </span>
          </button>
          {lockButton}
        </div>
        <EpisodeStep direction="next" destination={next} episodes={episodes} showSeason={showSeason} busy={busy} onClick={onNext} />
      </div>
    </nav>
  );
}
