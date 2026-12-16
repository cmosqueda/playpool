import { useEffect, useState } from 'react';

/** Matches the `side` variant in index.css. */
export const SIDE_LAYOUT_QUERY =
  '((min-width: 1024px) and (min-height: 480px)), ((min-width: 768px) and (min-height: 600px) and (orientation: landscape))';

export function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState(() =>
    typeof window === 'undefined' ? false : window.matchMedia(query).matches
  );

  useEffect(() => {
    const mq = window.matchMedia(query);
    const onChange = () => setMatches(mq.matches);
    onChange();
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, [query]);

  return matches;
}

/**
 * Returns true while the page is scrolled down and the user is moving further down.
 * Reappears on any meaningful upward scroll, or when back near the top.
 */
export function useHideOnScrollDown(options?: { threshold?: number; topOffset?: number }): boolean {
  const threshold = options?.threshold ?? 10;
  const topOffset = options?.topOffset ?? 96;
  const [hidden, setHidden] = useState(false);

  useEffect(() => {
    let lastY = window.scrollY;
    let ticking = false;

    const update = () => {
      ticking = false;
      const y = Math.max(0, window.scrollY);
      const delta = y - lastY;
      if (y <= topOffset) {
        setHidden(false);
        lastY = y;
      } else if (Math.abs(delta) >= threshold) {
        setHidden(delta > 0);
        lastY = y;
      }
    };

    const onScroll = () => {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(update);
    };

    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, [threshold, topOffset]);

  return hidden;
}
