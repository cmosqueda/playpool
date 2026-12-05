const PRESSABLE =
  'button, a[href], [role="button"], [role="tab"], .hig-press, .hig-pill, .hig-btn-opal';
const MAX_AREA = 90_000;

let installed = false;

function motionAllowed(): boolean {
  const root = document.documentElement;
  if (root.dataset.motion === 'reduced' || root.dataset.quality === 'performance') return false;
  return !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function clearRipples(): void {
  document.querySelectorAll('.hig-ripple-host').forEach((n) => n.remove());
}

function spawnRipple(el: HTMLElement, x: number, y: number): void {
  const rect = el.getBoundingClientRect();
  if (rect.width < 20 || rect.height < 20 || rect.width * rect.height > MAX_AREA) return;

  const host = document.createElement('span');
  host.className = 'hig-ripple-host';
  host.style.left = `${rect.left}px`;
  host.style.top = `${rect.top}px`;
  host.style.width = `${rect.width}px`;
  host.style.height = `${rect.height}px`;
  host.style.borderRadius = getComputedStyle(el).borderRadius;

  const localX = x - rect.left;
  const localY = y - rect.top;
  const radius = Math.hypot(Math.max(localX, rect.width - localX), Math.max(localY, rect.height - localY));
  const dot = document.createElement('span');
  dot.className = 'hig-ripple-dot';
  dot.style.width = dot.style.height = `${radius * 2}px`;
  dot.style.left = `${localX - radius}px`;
  dot.style.top = `${localY - radius}px`;

  host.appendChild(dot);
  document.body.appendChild(host);
  const remove = () => host.remove();
  dot.addEventListener('animationend', remove, { once: true });
  window.setTimeout(remove, 900);
}

/**
 * Global liquid touch ripple + origin for the ripple page transition.
 * Never touches the pressed element's own styles.
 */
export function installRipple(): void {
  if (installed || typeof document === 'undefined') return;
  installed = true;

  const root = document.documentElement;
  if (typeof document.startViewTransition === 'function') root.classList.add('hig-vt');

  document.addEventListener(
    'pointerdown',
    (e) => {
      root.style.setProperty('--vt-x', `${e.clientX}px`);
      root.style.setProperty('--vt-y', `${e.clientY}px`);

      if (!motionAllowed() || (e.pointerType === 'mouse' && e.button !== 0)) return;
      const target = (e.target as Element | null)?.closest<HTMLElement>(PRESSABLE);
      if (!target || target.hasAttribute('disabled') || target.dataset.noRipple !== undefined) return;
      if (target.getAttribute('aria-disabled') === 'true') return;
      spawnRipple(target, e.clientX, e.clientY);
    },
    { capture: true, passive: true }
  );

  // A touch that turns into a scroll must not leave a ripple hanging at the old position.
  document.addEventListener('pointercancel', clearRipples, { capture: true, passive: true });
}
