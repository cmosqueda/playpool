import { createElement, useEffect, useRef, type ElementType, type ReactNode } from 'react';

let observer: IntersectionObserver | null = null;

function reveal(el: Element): void {
  (el as HTMLElement).dataset.in = '';
  observer?.unobserve(el);
}

function getObserver(): IntersectionObserver | null {
  if (observer) return observer;
  if (typeof IntersectionObserver === 'undefined') return null;
  observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        // Anything already scrolled past counts as revealed so it never stays hidden above the fold.
        if (entry.isIntersecting || entry.boundingClientRect.top < 0) reveal(entry.target);
      }
    },
    { threshold: 0.08, rootMargin: '0px 0px -6% 0px' }
  );
  return observer;
}

interface RevealProps {
  as?: ElementType;
  className?: string;
  children?: ReactNode;
}

/**
 * Scroll reveal: fades and rises in once as it enters the viewport, then stops being observed.
 * One shared observer, DOM-only state (no React re-render), and the settled state has no transform.
 */
export function Reveal({ as = 'div', className = '', children }: RevealProps) {
  const ref = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = getObserver();
    if (!io) {
      reveal(el);
      return;
    }
    io.observe(el);
    return () => io.unobserve(el);
  }, []);

  return createElement(as, { ref, className: `hig-reveal ${className}` }, children);
}
