import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { registerBackHandler } from '@/lib/backHandlers';
import { isNative, lockOrientation, setImmersive, unlockOrientation } from '@/lib/native';

export interface PlayerOverlayContext {
  isFullscreen: boolean;
  toggleFullscreen: () => void;
  /** True when the player is currently shown wider than tall. */
  isLandscape: boolean;
  toggleOrientation: () => void;
}

interface OrientationApi {
  lock?: (orientation: string) => Promise<void>;
  unlock?: () => void;
}

function orientationApi(): OrientationApi | null {
  return typeof screen !== 'undefined' && screen.orientation ? (screen.orientation as unknown as OrientationApi) : null;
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
  const [domFullscreen, setDomFullscreen] = useState(false);
  // Inside the Android app the overlay already fills the screen, so "fullscreen" means hiding the system bars.
  const [nativeFullscreen, setNativeFullscreen] = useState(isNative());
  const isFullscreen = isNative() ? nativeFullscreen : domFullscreen;
  const [forcedLandscape, setForcedLandscape] = useState(false);
  const [deviceLandscape, setDeviceLandscape] = useState(() => window.innerWidth > window.innerHeight);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  // Hardware back closes the player instead of leaving the page behind it.
  useEffect(() => registerBackHandler(() => onCloseRef.current()), []);

  const enterFullscreen = useCallback(() => {
    if (isNative()) {
      setImmersive(true);
      setNativeFullscreen(true);
      return;
    }
    const el = rootRef.current;
    if (!el || document.fullscreenElement || !el.requestFullscreen) return;
    el.requestFullscreen({ navigationUI: 'hide' }).catch(() => undefined);
  }, []);

  const toggleFullscreen = useCallback(() => {
    if (isNative()) {
      setImmersive(!nativeFullscreen);
      setNativeFullscreen(!nativeFullscreen);
      return;
    }
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
    else enterFullscreen();
  }, [enterFullscreen, nativeFullscreen]);

  // Real orientation lock where the browser allows it (Android Chrome, in fullscreen); otherwise the
  // sheet is rotated with CSS, which is the only option on iOS Safari.
  const toggleOrientation = useCallback(async () => {
    const api = orientationApi();
    if (isNative()) {
      // The WebView has no screen.orientation.lock, so use the native plugin; CSS rotation is the fallback.
      if (deviceLandscape || forcedLandscape) {
        setForcedLandscape(false);
        if (deviceLandscape) await lockOrientation('portrait');
        else await unlockOrientation();
      } else if (!(await lockOrientation('landscape'))) {
        setForcedLandscape(true);
      }
      return;
    }
    if (deviceLandscape || forcedLandscape) {
      setForcedLandscape(false);
      if (deviceLandscape) {
        try {
          await api?.lock?.('portrait');
        } catch {
          // device stays as it is
        }
      } else {
        try {
          api?.unlock?.();
        } catch {
          // nothing to unlock
        }
      }
      return;
    }
    try {
      if (!document.fullscreenElement) await rootRef.current?.requestFullscreen?.({ navigationUI: 'hide' });
      if (!api?.lock) throw new Error('unsupported');
      await api.lock('landscape');
    } catch {
      setForcedLandscape(true);
    }
  }, [deviceLandscape, forcedLandscape]);

  useEffect(() => {
    const onResize = () => {
      const landscape = window.innerWidth > window.innerHeight;
      setDeviceLandscape(landscape);
      if (landscape) setForcedLandscape(false);
    };
    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', onResize);
    return () => {
      window.removeEventListener('resize', onResize);
      window.removeEventListener('orientationchange', onResize);
      try {
        orientationApi()?.unlock?.();
      } catch {
        // nothing to unlock
      }
      void unlockOrientation();
    };
  }, []);

  useEffect(() => {
    enterFullscreen();
    const onChange = () => setDomFullscreen(Boolean(document.fullscreenElement));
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
      setImmersive(false);
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
    };
  }, [enterFullscreen]);

  // The root can be the fullscreen element, and browsers force "transform: none" on that element,
  // so the rotation is applied to an inner wrapper instead.
  const forcedStyle: CSSProperties | undefined = forcedLandscape
    ? ({
        position: 'absolute',
        top: 0,
        left: 0,
        width: '100dvh',
        height: '100dvw',
        overflowY: 'auto',
        overscrollBehavior: 'contain',
        transform: 'rotate(90deg) translateY(-100%)',
        transformOrigin: 'top left',
        '--pp-vh': '100dvw',
      } as CSSProperties)
    : undefined;

  return createPortal(
    <div
      ref={rootRef}
      role="dialog"
      aria-modal="true"
      aria-label={`Playing ${title}`}
      className={`hig-media hig-player-enter fixed inset-0 z-[90] overscroll-contain bg-(--c-ink-deep) ${
        forcedLandscape ? 'overflow-hidden' : 'overflow-y-auto'
      }`}
    >
      <div style={forcedStyle}>
      {children({
        isFullscreen,
        toggleFullscreen,
        isLandscape: forcedLandscape || deviceLandscape,
        toggleOrientation: () => void toggleOrientation(),
      })}
      </div>
    </div>,
    document.body
  );
}
