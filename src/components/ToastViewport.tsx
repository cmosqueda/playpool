import { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, Info, X, XCircle } from 'lucide-react';
import { dismissToast, subscribeToasts, type ToastItem } from '@/lib/toast';

function ToastCard({ item }: { item: ToastItem }) {
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    if (paused) return;
    const timer = setTimeout(() => dismissToast(item.id), item.durationMs);
    return () => clearTimeout(timer);
  }, [item.id, item.durationMs, paused]);

  const iconMeta =
    item.variant === 'success'
      ? { Icon: CheckCircle2, bg: 'bg-[#30d158]/15 text-[#30d158]' }
      : item.variant === 'warning'
        ? { Icon: AlertTriangle, bg: 'bg-[#ff9f0a]/15 text-[#ff9f0a]' }
        : item.variant === 'error'
          ? { Icon: XCircle, bg: 'bg-[#ff453a]/15 text-[#ff453a]' }
          : { Icon: Info, bg: 'bg-[#38bdf8]/18 text-[#7dd3fc]' };

  const Icon = iconMeta.Icon;

  return (
    <div
      role="status"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      className="hig-frosted-popover hig-toast-enter pointer-events-auto flex w-full max-w-[356px] items-start gap-3 rounded-[16px] p-3.5"
    >
      <span
        className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-[8px] ${iconMeta.bg}`}
      >
        <Icon className="h-4 w-4" />
      </span>
      <div className="min-w-0 flex-1 pt-0.5">
        <p className="text-[13px] font-semibold leading-snug text-[#f5f5f7]">{item.title}</p>
        {item.description && (
          <p className="mt-0.5 text-[12px] leading-snug text-[#ebebf5]/60">{item.description}</p>
        )}
      </div>
      <button
        type="button"
        onClick={() => dismissToast(item.id)}
        aria-label="Dismiss notification"
        className="rounded-full p-1 text-[#ebebf5]/40 transition hover:bg-white/[0.1] hover:text-white"
      >
        <X className="h-3.5 w-3.5" />
      </button>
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
      className="pointer-events-none fixed right-4 top-[68px] z-[120] flex w-[calc(100vw-2rem)] max-w-[356px] flex-col gap-2.5 sm:right-6"
    >
      {toasts.map((item) => (
        <ToastCard key={item.id} item={item} />
      ))}
    </div>
  );
}
