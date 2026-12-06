import { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronDown, ChevronRight, Maximize2, Minimize2, RectangleHorizontal, RectangleVertical, SlidersHorizontal } from 'lucide-react';
import { useMediaQuery } from '@/lib/hooks';

export interface PlayerChromeProps {
  title: string;
  subtitle?: string;
  onClose: () => void;
  onNext?: () => void;
  isFullscreen: boolean;
  onToggleFullscreen: () => void;
  /** Opens the servers / shield settings sheet. */
  onOpenSettings?: () => void;
  /** Quick landscape / portrait switch, shown on touch devices. */
  isLandscape?: boolean;
  onToggleOrientation?: () => void;
  /** Source dropdown and extra controls, placed before Next / fullscreen. */
  children?: React.ReactNode;
}

const IDLE_HIDE_MS = 3500;

/**
 * Control bar that floats over the top of the video. Embedded players swallow pointer events,
 * so the bar shows on hover/tap of the top strip and fades out on its own after a few seconds.
 */
export function PlayerChrome({
  title,
  subtitle,
  onClose,
  onNext,
  isFullscreen,
  onToggleFullscreen,
  onOpenSettings,
  isLandscape = false,
  onToggleOrientation,
  children,
}: PlayerChromeProps) {
  const canRotate = useMediaQuery('(pointer: coarse), (max-width: 1023px)') && Boolean(onToggleOrientation);
  const [visible, setVisible] = useState(true);
  const timerRef = useRef<number | null>(null);

  const armHide = useCallback(() => {
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => setVisible(false), IDLE_HIDE_MS);
  }, []);

  const show = useCallback(() => {
    setVisible(true);
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    timerRef.current = null;
  }, []);

  useEffect(() => {
    armHide();
    return () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    };
  }, [armHide]);

  return (
    <div className="sticky top-0 z-30 -mb-3.5 h-0">
      <div
        className="group absolute inset-x-0 top-0 h-20"
        onPointerEnter={show}
        onPointerLeave={armHide}
        onPointerDown={show}
      >
        <div
          className={`flex items-start justify-between gap-3 bg-gradient-to-b from-black/80 via-black/40 to-transparent px-3 pb-10 pt-[max(0.75rem,env(safe-area-inset-top))] transition-opacity duration-300 ease-[var(--hig-fluid)] group-focus-within:opacity-100 sm:px-5 ${
            visible ? 'opacity-100' : 'pointer-events-none opacity-0 group-hover:pointer-events-auto'
          }`}
        >
          <button
            type="button"
            onClick={onClose}
            className="hig-pill hig-press inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full pl-2.5 pr-2.5 sm:pr-3.5 text-[13px] font-semibold text-(--c-white)"
          >
            <ChevronDown className="h-4 w-4" />
            <span className="max-sm:hidden">Details</span>
          </button>

          <div className="min-w-0 flex-1 pt-0.5 text-center max-sm:hidden">
            <p className="truncate text-[14px] font-semibold text-(--c-white) drop-shadow">{title}</p>
            {subtitle && <p className="truncate text-[11.5px] text-(--c-white)/65 drop-shadow">{subtitle}</p>}
          </div>

          <div className="flex min-w-0 shrink-0 items-center gap-1.5 max-sm:ml-auto sm:gap-2">
            {children}
            {onNext && (
              <button
                type="button"
                onClick={onNext}
                className="hig-pill hig-press hidden h-9 items-center gap-1 rounded-full pl-3.5 pr-2.5 text-[13px] font-medium text-(--c-white) sm:inline-flex"
              >
                Next
                <ChevronRight className="h-4 w-4" />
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
      </div>
    </div>
  );
}
