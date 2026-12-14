import { useEffect, useRef, useState, type Ref } from 'react';
import {
  ChevronDown,
  ListVideo,
  Maximize2,
  Minimize2,
  RectangleHorizontal,
  RectangleVertical,
  SlidersHorizontal,
} from 'lucide-react';
import { useMediaQuery } from '@/lib/hooks';

export interface PlayerChromeProps {
  title: string;
  subtitle?: string;
  onClose: () => void;
  bookmark?: React.ReactNode;
  episodes?: {
    panelId: string;
    open: boolean;
    buttonRef: Ref<HTMLButtonElement>;
    onOpen: () => void;
  };
  isFullscreen: boolean;
  onToggleFullscreen: () => void;
  /** Opens the servers / shield settings sheet. */
  onOpenSettings?: () => void;
  /** Quick landscape / portrait switch, shown on small and touch screens. */
  isLandscape?: boolean;
  onToggleOrientation?: () => void;
  /** Source dropdown and extra playback controls. */
  children?: React.ReactNode;
}

/**
 * Top menu of the player. It sits in its own row above the video so it never covers the
 * streaming provider's player; the video fills the space below it.
 */
export function PlayerChrome({
  title,
  subtitle,
  onClose,
  bookmark,
  episodes,
  isFullscreen,
  onToggleFullscreen,
  onOpenSettings,
  isLandscape = false,
  onToggleOrientation,
  children,
}: PlayerChromeProps) {
  const canRotate = useMediaQuery('(pointer: coarse), (max-width: 1023px)') && Boolean(onToggleOrientation);
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const [edges, setEdges] = useState({ left: false, right: false });

  // On narrow phones the button group scrolls sideways inside a bar that keeps the screen's width;
  // soft fades at the ends show which side has more buttons.
  useEffect(() => {
    const el = scrollerRef.current;
    if (!el) return;
    const measure = () => {
      const left = el.scrollLeft > 4;
      const right = el.scrollLeft + el.clientWidth < el.scrollWidth - 4;
      setEdges((prev) => (prev.left === left && prev.right === right ? prev : { left, right }));
    };
    measure();
    el.addEventListener('scroll', measure, { passive: true });
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => {
      el.removeEventListener('scroll', measure);
      ro.disconnect();
    };
  }, []);

  return (
    <div className="hig-player-chrome relative z-30 -mb-3.5 h-[var(--pp-player-bar-height)] shrink-0 border-b border-white/[0.08] bg-(--c-ink-deep)">
      <div
        ref={scrollerRef}
        className="hide-scrollbar flex h-full items-center justify-between gap-3 px-3 pt-[var(--pp-player-bar-inset)] max-sm:touch-pan-x max-sm:overflow-x-auto max-sm:overscroll-x-contain sm:px-5"
      >
      <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
        <button
          type="button"
          onClick={onClose}
          aria-label="Details"
          className="hig-pill hig-press inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full pl-2.5 pr-2.5 text-[13px] font-semibold text-(--c-white) sm:pr-3.5"
        >
          <ChevronDown className="h-4 w-4" />
          <span className="max-sm:hidden">Details</span>
        </button>
        {bookmark}
      </div>

      <div className="min-w-0 flex-1 text-center max-sm:hidden">
        <p className="truncate text-[14px] font-semibold leading-tight text-(--c-white)">{title}</p>
        {subtitle && <p className="truncate text-[11.5px] leading-tight text-(--c-white)/55">{subtitle}</p>}
      </div>

      <div className="flex shrink-0 items-center gap-1.5 max-sm:ml-auto sm:gap-2">
        {children}
        {episodes && (
          <button
            ref={episodes.buttonRef}
            type="button"
            aria-label="Episodes"
            aria-haspopup="dialog"
            aria-expanded={episodes.open}
            aria-controls={episodes.open ? episodes.panelId : undefined}
            title="Episodes"
            onClick={episodes.onOpen}
            className="hig-pill hig-press inline-flex size-11 shrink-0 items-center justify-center gap-1.5 rounded-full text-[13px] font-medium text-(--c-white) max-sm:order-first sm:h-9 sm:w-auto sm:px-3"
          >
            <ListVideo aria-hidden="true" className="size-4 text-(--c-accent)" />
            <span className="max-sm:hidden">Episodes</span>
          </button>
        )}
        {canRotate && (
          <button
            type="button"
            onClick={onToggleOrientation}
            aria-label={isLandscape ? 'View in portrait' : 'View in landscape'}
            title={isLandscape ? 'View in portrait' : 'View in landscape'}
            className="hig-pill hig-press flex h-9 w-9 items-center justify-center rounded-full text-(--c-white)"
          >
            {isLandscape ? <RectangleVertical className="h-4 w-4" /> : <RectangleHorizontal className="h-4 w-4" />}
          </button>
        )}
        {onOpenSettings && (
          <button
            type="button"
            onClick={onOpenSettings}
            aria-label="Playback settings"
            className="hig-pill hig-press flex h-9 w-9 items-center justify-center rounded-full text-(--c-white)"
          >
            <SlidersHorizontal className="h-4 w-4" />
          </button>
        )}
        <button
          type="button"
          onClick={onToggleFullscreen}
          aria-label={isFullscreen ? 'Exit full screen' : 'Enter full screen'}
          className="hig-pill hig-press flex h-9 w-9 items-center justify-center rounded-full text-(--c-white)"
        >
          {isFullscreen ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
        </button>
      </div>
      </div>
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute inset-y-0 left-0 w-8 bg-gradient-to-r from-(--c-ink-deep) to-transparent transition-opacity duration-200 sm:hidden ${
          edges.left ? 'opacity-100' : 'opacity-0'
        }`}
      />
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute inset-y-0 right-0 w-8 bg-gradient-to-l from-(--c-ink-deep) to-transparent transition-opacity duration-200 sm:hidden ${
          edges.right ? 'opacity-100' : 'opacity-0'
        }`}
      />
    </div>
  );
}
