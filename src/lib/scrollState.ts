const THRESHOLD = 8;

let installed = false;

/**
 * Mirrors "page is scrolled" onto <html data-scrolled>. One passive listener that only touches the
 * DOM when the state flips, so scrolling never schedules React work.
 */
export function installScrollState(): void {
  if (installed || typeof window === 'undefined') return;
  installed = true;

  const root = document.documentElement;
  let scrolled = false;

  const sync = () => {
    const next = window.scrollY > THRESHOLD;
    if (next === scrolled) return;
    scrolled = next;
    if (next) root.dataset.scrolled = '';
    else delete root.dataset.scrolled;
  };

  sync();
  window.addEventListener('scroll', sync, { passive: true });
}
