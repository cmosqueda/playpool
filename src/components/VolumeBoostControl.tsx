import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Volume2, X } from 'lucide-react';
import { useMediaQuery } from '@/lib/hooks';
import {
  BOOST_PRESETS,
  MAX_BOOST,
  MIN_BOOST,
  formatBoost,
  type BoostStatus,
} from '@/lib/volumeBoost';

/** Only the fullscreen element is drawn in fullscreen, so popovers must be mounted inside it. */
function portalHost(): HTMLElement {
  return (document.fullscreenElement as HTMLElement | null) ?? document.body;
}

interface VolumeBoostControlProps {
  value: number;
  onChange: (value: number) => void;
  status: BoostStatus;
  /** When set, the control explains why boosting is unavailable and the slider is disabled. */
  unavailableReason?: string | null;
  /** Buttons shown with the unavailable reason, e.g. install the extension or switch players. */
  unavailableActions?: { label: string; onClick: () => void; primary?: boolean }[];
}

const STATUS_COPY: Record<BoostStatus, { text: string; tone: string } | null> = {
  idle: null,
  applied: { text: 'Boost active', tone: 'text-(--c-green)' },
  blocked: {
    text: 'The browser keeps audio processing locked until you interact with the video. Click the video once and the boost applies automatically.',
    tone: 'text-(--c-orange)',
  },
  unsupported: {
    text: 'This source streams its audio in a way the browser won’t let anyone amplify. Switch to another server, or use HLS.js Direct.',
    tone: 'text-(--c-red)',
  },
  'no-video': {
    text: 'Waiting for the video to start…',
    tone: 'text-(--c-sub)/70',
  },
};



function BoostPanel({
  value,
  onChange,
  status,
  unavailableReason,
  unavailableActions,
  onClose,
}: VolumeBoostControlProps & { onClose?: () => void }) {
  const copy = STATUS_COPY[status];
  const disabled = Boolean(unavailableReason);
  const pct = ((value - MIN_BOOST) / (MAX_BOOST - MIN_BOOST)) * 100;

  return (
    <div className="space-y-3.5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-[13px] font-semibold text-(--c-white)">Volume boost</p>
          <p className="text-[11.5px] text-(--c-sub)/60">Amplifies audio beyond 100%, up to 200%.</p>
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close volume boost"
            className="hig-pill flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-(--c-sub)"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      <div className="flex items-baseline justify-between">
        <span className="text-[30px] font-bold tabular-nums tracking-[-0.03em] text-(--c-white)">
          {formatBoost(value)}
        </span>
        {value > MIN_BOOST && !disabled && (
          <button
            type="button"
            onClick={() => onChange(MIN_BOOST)}
            className="text-[12px] font-medium text-(--c-accent) hover:underline"
          >
            Reset
          </button>
        )}
      </div>

      <input
        type="range"
        min={MIN_BOOST * 100}
        max={MAX_BOOST * 100}
        step={5}
        value={Math.round(value * 100)}
        disabled={disabled}
        aria-label="Volume boost percentage"
        aria-valuetext={formatBoost(value)}
        onChange={(e) => onChange(Number(e.target.value) / 100)}
        style={{
          background: `linear-gradient(90deg, var(--c-primary) ${pct}%, color-mix(in srgb, var(--c-line) 18%, transparent) ${pct}%)`,
        }}
        className="h-2 w-full cursor-pointer appearance-none rounded-full accent-(--c-primary) disabled:cursor-not-allowed disabled:opacity-40"
      />

      <div className="grid grid-cols-5 gap-1.5">
        {BOOST_PRESETS.map((p) => (
          <button
            key={p}
            type="button"
            disabled={disabled}
            onClick={() => onChange(p)}
            className={`hig-press rounded-full py-1.5 text-[12px] font-medium disabled:opacity-40 ${
              Math.abs(value - p) < 0.001
                ? 'hig-btn-opal font-semibold'
                : 'bg-(--c-accent)/[0.1] text-(--c-sub)/80'
            }`}
          >
            {formatBoost(p)}
          </button>
        ))}
      </div>

      {unavailableReason ? (
        <div className="space-y-2.5">
          <p className="rounded-[12px] bg-(--c-orange)/10 px-3 py-2 text-[12px] leading-snug text-(--c-orange)">
            {unavailableReason}
          </p>
          {unavailableActions?.map((action) => (
            <button
              key={action.label}
              type="button"
              onClick={action.onClick}
              className={`hig-press w-full rounded-full py-2 text-[13px] font-semibold ${
                action.primary ? 'hig-btn-opal' : 'hig-pill text-(--c-sub)'
              }`}
            >
              {action.label}
            </button>
          ))}
        </div>
      ) : (
        <>
          {value > 1.5 && (
            <p className="text-[11.5px] leading-snug text-(--c-sub)/60">
              Above 150% loud scenes can distort. A built-in limiter softens peaks, but lower it if
              the sound crackles.
            </p>
          )}
          {copy && (
            <p aria-live="polite" className={`text-[12px] leading-snug ${copy.tone}`}>
              {copy.text}
            </p>
          )}
        </>
      )}
    </div>
  );
}

export function VolumeBoostControl(props: VolumeBoostControlProps) {
  const { value, status, unavailableReason } = props;
  const isMobile = useMediaQuery('(max-width: 767px)');
  const [open, setOpen] = useState(false);
  const [anchor, setAnchor] = useState<{ left: number; top?: number; bottom?: number } | null>(null);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);

  const toggle = () => {
    if (open) {
      setOpen(false);
      return;
    }
    // Glass panels create their own stacking contexts, so the popover is portaled to <body>
    // and pinned to the button instead of being absolutely positioned inside the toolbar.
    const rect = wrapRef.current?.getBoundingClientRect();
    if (rect) {
      const width = 304;
      const left = Math.max(8, Math.min(rect.left, window.innerWidth - width - 8));
      const spaceBelow = window.innerHeight - rect.bottom;
      setAnchor(
        spaceBelow >= 380 || spaceBelow >= rect.top
          ? { left, top: rect.bottom + 8 }
          : { left, bottom: window.innerHeight - rect.top + 8 }
      );
    }
    setOpen(true);
  };

  useEffect(() => {
    if (!open || isMobile) return;
    const close = () => setOpen(false);
    const onDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (wrapRef.current?.contains(target) || popoverRef.current?.contains(target)) return;
      close();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
    };
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    window.addEventListener('resize', close);
    window.addEventListener('scroll', close, { passive: true, capture: true });
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', close);
      window.removeEventListener('scroll', close, true);
    };
  }, [open, isMobile]);

  const boosting = value > MIN_BOOST && !unavailableReason;
  const failing = boosting && (status === 'blocked' || status === 'unsupported');

  return (
    <div ref={wrapRef} className="relative inline-block">
      <button
        type="button"
        onClick={toggle}
        aria-expanded={open}
        aria-haspopup="dialog"
        title="Volume boost (up to 200%)"
        className={`hig-pill hig-press inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[12px] font-semibold ${
          failing
            ? 'text-(--c-orange)'
            : boosting
              ? 'text-(--c-accent)'
              : 'text-(--c-sub)/85 hover:text-(--c-text)'
        }`}
      >
        <Volume2 className="h-3.5 w-3.5" />
        <span className={boosting ? '' : 'max-sm:hidden'}>{boosting ? formatBoost(value) : 'Boost'}</span>
      </button>

      {open &&
        !isMobile &&
        anchor &&
        createPortal(
          <div
            ref={popoverRef}
            role="dialog"
            aria-label="Volume boost"
            style={{ left: anchor.left, top: anchor.top, bottom: anchor.bottom }}
            className="hig-frosted-popover hig-popover-enter fixed z-[100] w-[19rem] rounded-[18px] p-4"
          >
            <BoostPanel {...props} />
          </div>,
          portalHost()
        )}

      {open &&
        isMobile &&
        createPortal(
          <div
            className="hig-backdrop-enter fixed inset-0 z-[100] flex items-end bg-black/60 backdrop-blur-sm"
            onClick={() => setOpen(false)}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-label="Volume boost"
              onClick={(e) => e.stopPropagation()}
              className="hig-frosted-popover hig-sheet-enter w-full rounded-t-[28px] px-5 pb-[max(20px,env(safe-area-inset-bottom))] pt-3"
            >
              <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-(--c-white)/25" />
              <BoostPanel {...props} onClose={() => setOpen(false)} />
            </div>
          </div>,
          portalHost()
        )}
    </div>
  );
}
