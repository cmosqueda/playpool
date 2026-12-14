import { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown, Radio, Server, X } from 'lucide-react';
import type { EmbedProviderId, ResolvedProvider } from '@shared/types';

interface SourceSelectProps {
  providers: ResolvedProvider[];
  activeId: EmbedProviderId | null;
  hlsActive: boolean;
  hlsReady: boolean;
  trustAllSources: boolean;
  onSelectProvider: (id: EmbedProviderId) => void;
  onSelectHls: () => void;
}

export function SourceSelect({
  providers,
  activeId,
  hlsActive,
  hlsReady,
  trustAllSources,
  onSelectProvider,
  onSelectHls,
}: SourceSelectProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setOpen(false);
      }
    };
    document.addEventListener('pointerdown', onDown);
    window.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      window.removeEventListener('keydown', onKey, true);
    };
  }, [open]);

  const active = providers.find((p) => p.id === activeId);
  const label = hlsActive ? 'HLS.js Direct' : (active?.name ?? 'Source');

  const dot = (p: ResolvedProvider) =>
    !p.available ? 'bg-(--c-white)/20' : trustAllSources || p.sandboxCompatible ? 'bg-(--c-green)' : 'bg-(--c-orange)';

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="listbox"
        aria-expanded={open}
        className="hig-pill hig-press inline-flex h-9 max-w-[8.5rem] sm:max-w-[11rem] items-center gap-2 rounded-full pl-3 pr-2.5 text-[13px] font-semibold text-(--c-white)"
      >
        {hlsActive ? <Radio className="h-3.5 w-3.5 shrink-0 text-(--c-green)" /> : <Server className="h-3.5 w-3.5 shrink-0 text-(--c-accent)" />}
        <span className="truncate">{label}</span>
        <ChevronDown
          className={`h-4 w-4 shrink-0 text-(--c-white)/60 transition-transform duration-300 ease-[var(--hig-spring)] ${
            open ? 'rotate-180' : ''
          }`}
        />
      </button>

      {open && (
        <>
          <div
            aria-hidden="true"
            onClick={() => setOpen(false)}
            className="hig-backdrop-enter fixed inset-0 z-30 bg-black/45 sm:hidden"
          />
          <div
            role="listbox"
            aria-label="Choose a source"
            className="hig-frosted-popover hig-popover-enter fixed inset-x-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-40 rounded-[22px] p-1.5 sm:absolute sm:inset-x-auto sm:bottom-auto sm:right-0 sm:top-[calc(100%+10px)] sm:w-[18.5rem] sm:rounded-[20px]"
          >
          <div className="flex items-center justify-between pr-1">
            <p className="px-3 pb-1.5 pt-2 text-[11px] font-semibold uppercase tracking-[0.1em] text-(--c-accent-soft)/45">
            Source
          </p>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Close source list"
              className="hig-pill hig-press flex h-8 w-8 items-center justify-center rounded-full text-(--c-text) sm:hidden"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="max-h-[min(22rem,58dvh)] overflow-y-auto hide-scrollbar">
            {providers.map((p) => {
              const selected = !hlsActive && p.id === activeId;
              return (
                <button
                  key={p.id}
                  type="button"
                  role="option"
                  aria-selected={selected}
                  disabled={!p.available}
                  title={p.reason}
                  onClick={() => {
                    onSelectProvider(p.id);
                    setOpen(false);
                  }}
                  className={`hig-press flex w-full items-center gap-3 rounded-[14px] px-3 py-2.5 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
                    selected ? 'bg-(--c-primary)/[0.18]' : 'enabled:hover:bg-(--c-white)/[0.07]'
                  }`}
                >
                  <span className={`h-2 w-2 shrink-0 rounded-full ${dot(p)}`} />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-1.5">
                      <span className="truncate text-[13.5px] font-semibold text-(--c-white)">{p.name}</span>
                      {p.supportsSubDub && (
                        <span className="rounded bg-(--c-purple)/20 px-1.5 py-px text-[9.5px] font-semibold text-(--c-purple)">
                          SUB/DUB
                        </span>
                      )}
                    </span>
                    <span className="block truncate text-[11.5px] text-(--c-sub)/50">
                      {p.available ? p.domain : (p.reason ?? 'Unavailable')}
                    </span>
                  </span>
                  {selected && <Check className="h-4 w-4 shrink-0 text-(--c-accent)" />}
                </button>
              );
            })}
          </div>

          <div className="mx-2 my-1.5 h-px bg-(--c-white)/[0.08]" />
          <button
            type="button"
            role="option"
            aria-selected={hlsActive}
            onClick={() => {
              onSelectHls();
              setOpen(false);
            }}
            className={`hig-press flex w-full items-center gap-3 rounded-[14px] px-3 py-2.5 text-left transition-colors ${
              hlsActive ? 'bg-(--c-primary)/[0.18]' : 'hover:bg-(--c-white)/[0.07]'
            }`}
          >
            <Radio className="h-3.5 w-3.5 shrink-0 text-(--c-green)" />
            <span className="min-w-0 flex-1">
              <span className="block text-[13.5px] font-semibold text-(--c-white)">HLS.js Direct</span>
              <span className="block text-[11.5px] text-(--c-sub)/50">
                {hlsReady ? 'Stream captured · no ad frames' : 'Paste or capture an .m3u8 stream'}
              </span>
            </span>
            {hlsActive && <Check className="h-4 w-4 shrink-0 text-(--c-accent)" />}
          </button>
          </div>
        </>
      )}
    </div>
  );
}
