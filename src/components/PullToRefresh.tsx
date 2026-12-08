import { useEffect, useRef } from 'react';
import { PlayPoolMark } from './PlayPoolLogo';

interface PullToRefreshProps {
  onRefresh: () => void;
}

const THRESHOLD = 74;
const MAX_PULL = 120;
const MIN_SPIN_MS = 800;

/**
 * Touch pull-to-refresh. It only engages when the page is scrolled to the very top, no overlay is
 * open and the gesture is a mostly vertical downward drag. The indicator is moved directly through
 * the DOM so dragging never re-renders React. Releasing past the threshold remounts the current page.
 */
export function PullToRefresh({ onRefresh }: PullToRefreshProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const markRef = useRef<HTMLDivElement | null>(null);
  const onRefreshRef = useRef(onRefresh);
  onRefreshRef.current = onRefresh;

  useEffect(() => {
    const host = hostRef.current;
    const mark = markRef.current;
    if (!host || !mark) return;
    if (!window.matchMedia('(pointer: coarse)').matches) return;

    let startX = 0;
    let startY = 0;
    let pulling = false;
    let armed = false;
    let refreshing = false;
    let locked = false;

    const paint = (distance: number, animate: boolean) => {
      const progress = Math.min(1, distance / THRESHOLD);
      host.style.transition = animate ? 'transform 420ms cubic-bezier(0.32, 0.72, 0, 1), opacity 260ms ease' : 'none';
      host.style.transform = `translate3d(-50%, ${distance - 64}px, 0)`;
      host.style.opacity = String(Math.min(1, progress * 1.2));
      mark.style.transition = animate ? 'transform 420ms cubic-bezier(0.32, 0.72, 0, 1)' : 'none';
      mark.style.transform = `rotate(${progress * 220}deg) scale(${0.6 + progress * 0.4})`;
    };

    const reset = () => {
      pulling = false;
      armed = false;
      paint(0, true);
    };

    const blocked = () =>
      document.body.style.overflow === 'hidden' ||
      document.documentElement.style.overflow === 'hidden' ||
      Boolean(document.fullscreenElement);

    const onStart = (e: TouchEvent) => {
      if (refreshing || e.touches.length !== 1 || window.scrollY > 0 || blocked()) {
        locked = true;
        return;
      }
      locked = false;
      startX = e.touches[0].clientX;
      startY = e.touches[0].clientY;
      pulling = false;
      armed = false;
    };

    const onMove = (e: TouchEvent) => {
      if (locked || refreshing) return;
      const dy = e.touches[0].clientY - startY;
      const dx = e.touches[0].clientX - startX;

      if (!pulling) {
        // Wait for a clear downward drag; sideways swipes (carousels) never start a pull.
        if (dy < 10 || Math.abs(dx) > dy) {
          if (dy < -4 || Math.abs(dx) > 12) locked = true;
          return;
        }
        if (window.scrollY > 0) {
          locked = true;
          return;
        }
        pulling = true;
      }

      if (e.cancelable) e.preventDefault();
      const distance = Math.min(MAX_PULL, dy * 0.5);
      paint(distance, false);

      const nowArmed = distance >= THRESHOLD;
      if (nowArmed && !armed) navigator.vibrate?.(8);
      armed = nowArmed;
    };

    const onEnd = () => {
      if (!pulling) return;
      if (!armed) {
        reset();
        return;
      }
      refreshing = true;
      pulling = false;
      armed = false;
      paint(THRESHOLD * 0.85, true);
      mark.style.animation = 'higLoaderMark 0.9s ease-in-out infinite';
      onRefreshRef.current();
      window.setTimeout(() => {
        mark.style.animation = '';
        refreshing = false;
        paint(0, true);
      }, MIN_SPIN_MS);
    };

    // A non-passive touchmove makes every touch scroll wait on the main thread, so it is only
    // attached while the page sits at the very top, the only place a pull can start.
    let moveAttached = false;
    const syncMove = () => {
      const wantMove = window.scrollY <= 0;
      if (wantMove === moveAttached) return;
      moveAttached = wantMove;
      if (wantMove) window.addEventListener('touchmove', onMove, { passive: false });
      else window.removeEventListener('touchmove', onMove);
    };

    window.addEventListener('touchstart', onStart, { passive: true });
    window.addEventListener('scroll', syncMove, { passive: true });
    window.addEventListener('touchend', onEnd, { passive: true });
    window.addEventListener('touchcancel', reset, { passive: true });
    syncMove();
    paint(0, false);
    return () => {
      window.removeEventListener('touchstart', onStart);
      window.removeEventListener('scroll', syncMove);
      window.removeEventListener('touchmove', onMove);
      window.removeEventListener('touchend', onEnd);
      window.removeEventListener('touchcancel', reset);
    };
  }, []);

  return (
    <div
      ref={hostRef}
      aria-hidden="true"
      className="hig-media pointer-events-none fixed left-1/2 top-[calc(56px+env(safe-area-inset-top))] z-[130]"
      style={{ opacity: 0, transform: 'translate3d(-50%, -64px, 0)' }}
    >
      <div className="flex h-11 w-11 items-center justify-center rounded-full bg-[#0a1626]/90 shadow-[0_8px_24px_rgba(2,8,18,0.5)] ring-1 ring-white/15 backdrop-blur-md">
        <div ref={markRef}>
          <PlayPoolMark size={24} />
        </div>
      </div>
    </div>
  );
}
