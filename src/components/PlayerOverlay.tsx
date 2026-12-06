import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

export interface PlayerOverlayContext {
  isFullscreen: boolean;
  toggleFullscreen: () => void;
}

interface PlayerOverlayProps {
  title: string;
  onClose: () => void;
  children: (ctx: PlayerOverlayContext) => React.ReactNode;
}

/**
 * Full-screen player sheet. It is portaled to <body> so it is never trapped inside a transformed
 * page wrapper, asks the browser for real fullscreen on open (the Play tap is the user gesture),
 * and locks background scroll while it is up. Controls live inside the player as an overlay.
 */
export function PlayerOverlay({ title, onClose, children }: PlayerOverlayProps) {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const enterFullscreen = useCallback(() => {
    const el = rootRef.current;
    if (!el || document.fullscreenElement || !el.requestFullscreen) return;
    el.requestFullscreen({ navigationUI: 'hide' }).catch(() => undefined);
  }, []);

  const toggleFullscreen = useCallback(() => {
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
    else enterFullscreen();
  }, [enterFullscreen]);

  useEffect(() => {
    enterFullscreen();
    const onChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onChange);

    // html carries its own overflow-x rule, so body alone would leave a second page scrollbar.
    const root = document.documentElement;
    const previousBody = document.body.style.overflow;
    const previousRoot = root.style.overflow;
    document.body.style.overflow = 'hidden';
    root.style.overflow = 'hidden';

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !document.fullscreenElement) onCloseRef.current();
    };
    window.addEventListener('keydown', onKey);

    return () => {
      document.removeEventListener('fullscreenchange', onChange);
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = previousBody;
      root.style.overflow = previousRoot;
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
    };
  }, [enterFullscreen]);

  return createPortal(
    <div
      ref={rootRef}
      role="dialog"
      aria-modal="true"
      aria-label={`Playing ${title}`}
      className="hig-media hig-player-enter fixed inset-0 z-[90] overflow-y-auto overscroll-contain bg-[#02060c]"
    >
      {children({ isFullscreen, toggleFullscreen })}
    </div>,
    document.body
  );
}
