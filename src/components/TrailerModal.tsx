import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import type { TrailerInfo } from '@shared/types';

interface TrailerModalProps {
  trailer: TrailerInfo;
  title: string;
  onClose: () => void;
}

/**
 * The YouTube player is only mounted while this modal is open, so a details page never loads it
 * (or any YouTube scripts) unless the viewer actually asks for the trailer.
 */
export function TrailerModal({ trailer, title, onClose }: TrailerModalProps) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = previous;
    };
  }, [onClose]);

  return createPortal(
    <div
      className="hig-media hig-backdrop-enter fixed inset-0 z-[110] flex items-center justify-center bg-black/80 p-3 backdrop-blur-sm sm:p-8"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`${title} trailer`}
        onClick={(e) => e.stopPropagation()}
        className="hig-sheet-enter relative w-full max-w-5xl"
      >
        <div className="aspect-video w-full overflow-hidden rounded-[22px] bg-black shadow-[0_30px_80px_rgba(0,0,0,0.7)] ring-1 ring-white/15">
          <iframe
            src={`https://www.youtube-nocookie.com/embed/${trailer.key}?autoplay=1&rel=0&modestbranding=1&playsinline=1`}
            title={`${title} trailer`}
            className="h-full w-full border-0"
            allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
            allowFullScreen
            referrerPolicy="strict-origin-when-cross-origin"
            sandbox="allow-scripts allow-same-origin allow-presentation"
          />
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close trailer"
          className="hig-pill hig-press absolute -top-12 right-0 flex h-9 w-9 items-center justify-center rounded-full text-(--c-white)"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>,
    document.body
  );
}
