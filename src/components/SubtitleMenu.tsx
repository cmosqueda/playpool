import { useEffect, useRef, useState } from 'react';
import { Captions, Check, Minus, Plus } from 'lucide-react';

export interface SubtitleChoice {
  key: string;
  label: string;
  /** Where the track came from, shown as a small tag. */
  origin: 'stream' | 'player' | 'online';
}

interface SubtitleMenuProps {
  options: SubtitleChoice[];
  active: string;
  onSelect: (key: string) => void;
  /** Seconds to shift the active track; undefined hides the timing controls. */
  offset?: number;
  onOffsetChange?: (seconds: number) => void;
}

const ORIGIN_TAG: Record<SubtitleChoice['origin'], string> = {
  stream: 'Stream',
  player: 'Player',
  online: 'Online',
};

export function SubtitleMenu({ options, active, onSelect, offset, onOffsetChange }: SubtitleMenuProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const current = options.find((o) => o.key === active);
  const showTiming = offset !== undefined && onOffsetChange && active !== 'off';

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="listbox"
        aria-expanded={open}
        className={`hig-pill hig-press inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[12px] font-medium ${
          current ? 'text-(--c-accent)' : 'text-(--c-text)'
        }`}
      >
        <Captions className="h-3.5 w-3.5" />
        {current ? current.label : options.length > 0 ? 'Subtitles' : 'No subtitles'}
      </button>

      {open && (
        <div
          role="listbox"
          aria-label="Subtitles"
          className="hig-frosted-popover hig-popover-enter absolute bottom-[calc(100%+8px)] right-0 z-40 w-[17rem] max-w-[calc(100vw-2rem)] rounded-[18px] p-1.5 sm:left-auto"
        >
          <div className="max-h-64 overflow-y-auto hide-scrollbar">
            <button
              type="button"
              role="option"
              aria-selected={active === 'off'}
              onClick={() => {
                onSelect('off');
                setOpen(false);
              }}
              className={`hig-press flex w-full items-center justify-between rounded-[12px] px-3 py-2.5 text-left text-[13px] font-medium text-(--c-text) ${
                active === 'off' ? 'bg-(--c-primary)/[0.18]' : 'hover:bg-(--c-white)/[0.07]'
              }`}
            >
              Off
              {active === 'off' && <Check className="h-4 w-4 text-(--c-accent)" />}
            </button>

            {options.map((o) => (
              <button
                key={o.key}
                type="button"
                role="option"
                aria-selected={active === o.key}
                onClick={() => {
                  onSelect(o.key);
                  setOpen(false);
                }}
                className={`hig-press flex w-full items-center justify-between gap-2 rounded-[12px] px-3 py-2.5 text-left text-[13px] text-(--c-text) ${
                  active === o.key ? 'bg-(--c-primary)/[0.18]' : 'hover:bg-(--c-white)/[0.07]'
                }`}
              >
                <span className="min-w-0 truncate font-medium">{o.label}</span>
                <span className="flex shrink-0 items-center gap-2">
                  <span className="rounded bg-(--c-white)/[0.1] px-1.5 py-px text-[10px] font-semibold text-(--c-label)/65">
                    {ORIGIN_TAG[o.origin]}
                  </span>
                  {active === o.key && <Check className="h-4 w-4 text-(--c-accent)" />}
                </span>
              </button>
            ))}

            {options.length === 0 && (
              <p className="px-3 py-3 text-[12px] leading-snug text-(--c-label)/60">
                This stream has no subtitle tracks. Subtitles from the embed player appear here once it has played for a
                moment with the PlayPool Shield installed.
              </p>
            )}
          </div>

          {showTiming && (
            <div className="mt-1 flex items-center justify-between gap-2 border-t border-(--c-white)/[0.1] px-3 pb-1.5 pt-2.5">
              <span className="text-[12px] font-medium text-(--c-label)/70">Timing</span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  aria-label="Show subtitles later"
                  onClick={() => onOffsetChange(Math.round(((offset ?? 0) - 0.25) * 100) / 100)}
                  className="hig-pill hig-press flex h-7 w-7 items-center justify-center rounded-full text-(--c-text)"
                >
                  <Minus className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => onOffsetChange(0)}
                  title="Reset timing"
                  className="min-w-[3.6rem] text-center text-[12px] font-semibold tabular-nums text-(--c-text)"
                >
                  {(offset ?? 0) >= 0 ? '+' : ''}
                  {(offset ?? 0).toFixed(2)}s
                </button>
                <button
                  type="button"
                  aria-label="Show subtitles earlier"
                  onClick={() => onOffsetChange(Math.round(((offset ?? 0) + 0.25) * 100) / 100)}
                  className="hig-pill hig-press flex h-7 w-7 items-center justify-center rounded-full text-(--c-text)"
                >
                  <Plus className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
