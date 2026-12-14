import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, Info, X, XCircle } from 'lucide-react';
import { dismissToast, subscribeToasts, type ToastItem } from '@/lib/toast';

const SWIPE_DISMISS_PX = 34;

function ToastCard({ item }: { item: ToastItem }) {
  const [paused, setPaused] = useState(false);
  const [dragY, setDragY] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const startYRef = useRef<number | null>(null);
  const dragYRef = useRef(0);

  useEffect(() => {
    if (paused || dragging || leaving) return;
    const timer = setTimeout(() => dismissToast(item.id), item.durationMs);
    return () => clearTimeout(timer);
  }, [item.id, item.durationMs, paused, dragging, leaving]);

  const leave = () => {
    if (leaving) return;
    setLeaving(true);
    window.setTimeout(() => dismissToast(item.id), 200);
  };

  const iconMeta =
    item.variant === 'success'
      ? { Icon: CheckCircle2, bg: 'bg-(--c-green)/15 text-(--c-green)', bar: 'bg-(--c-green)' }
      : item.variant === 'warning'
        ? { Icon: AlertTriangle, bg: 'bg-(--c-orange)/15 text-(--c-orange)', bar: 'bg-(--c-orange)' }
        : item.variant === 'error'
          ? { Icon: XCircle, bg: 'bg-(--c-red)/15 text-(--c-red)', bar: 'bg-(--c-red)' }
          : { Icon: Info, bg: 'bg-(--c-primary)/18 text-(--c-accent)', bar: 'bg-(--c-primary)' };

  const Icon = iconMeta.Icon;

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button')) return;
    startYRef.current = e.clientY;
    dragYRef.current = 0;
    setDragging(true);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // pointer capture unavailable
    }
  };

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (startYRef.current === null) return;
    // Swipe up dismisses; pulling down only resists a little, like a real iOS banner.
    const dy = e.clientY - startYRef.current;
    const next = dy < 0 ? dy : dy * 0.18;
    dragYRef.current = next;
    setDragY(next);
  };

  const onPointerEnd = () => {
    if (startYRef.current === null) return;
    startYRef.current = null;
    setDragging(false);
    if (dragYRef.current < -SWIPE_DISMISS_PX) leave();
    else {
      dragYRef.current = 0;
      setDragY(0);
    }
  };

  const transform = leaving
    ? 'translate3d(0, -130%, 0) scale(0.96)'
    : dragY !== 0
      ? `translate3d(0, ${dragY}px, 0)`
      : undefined;

  return (
    <div
      role="status"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerEnd}
      onPointerCancel={onPointerEnd}
      style={{
        transform,
        opacity: leaving ? 0 : 1,
        transition: dragging
          ? 'none'
          : 'transform 240ms var(--hig-sheet), opacity 200ms var(--hig-fluid)',
        ['--hig-banner-ms' as string]: `${item.durationMs}ms`,
      }}
      className="hig-frosted-popover hig-toast-enter hig-banner pointer-events-auto relative flex w-full select-none items-start gap-3 overflow-hidden rounded-[22px] p-3.5 md:max-w-[356px] md:rounded-[16px]"
    >
      <span
        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] md:h-7 md:w-7 md:rounded-[8px] ${iconMeta.bg}`}
      >
        <Icon className="h-4 w-4" />
      </span>
      <div className="min-w-0 flex-1 pt-0.5">
        <p className="text-[13.5px] font-semibold leading-snug text-(--c-text) md:text-[13px]">
          {item.title}
        </p>
        {item.description && (
          <p className="mt-0.5 text-[12.5px] leading-snug text-(--c-label)/65 md:text-[12px]">
            {item.description}
          </p>
        )}
      </div>
      <button
        type="button"
        onClick={leave}
        aria-label="Dismiss notification"
        className="rounded-full p-1.5 text-(--c-label)/45 transition hover:bg-(--c-white)/[0.1] hover:text-(--c-white)"
      >
        <X className="h-3.5 w-3.5" />
      </button>

      {!paused && !dragging && !leaving && (
        <span
          aria-hidden="true"
          className={`hig-banner-progress pointer-events-none absolute inset-x-0 bottom-0 h-[2px] opacity-70 ${iconMeta.bar}`}
        />
      )}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute left-1/2 top-1.5 h-1 w-9 -translate-x-1/2 rounded-full bg-(--c-white)/20 md:hidden"
      />
    </div>
  );
}

export function ToastViewport() {
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  useEffect(() => subscribeToasts(setToasts), []);

  if (toasts.length === 0) return null;

  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed inset-x-3 top-[max(10px,env(safe-area-inset-top))] z-[120] flex flex-col gap-2 md:inset-x-auto md:right-6 md:top-[68px] md:w-[356px] md:gap-2.5"
    >
      {toasts.map((item) => (
        <ToastCard key={item.id} item={item} />
      ))}
    </div>
  );
}
