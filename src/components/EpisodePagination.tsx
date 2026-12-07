import { ChevronLeft, ChevronRight } from 'lucide-react';

interface EpisodePaginationProps {
  page: number;
  pageCount: number;
  onPageChange: (page: number) => void;
}

const buttonClass = 'hig-pill inline-flex min-h-11 items-center gap-1 rounded-full px-2.5 text-[13px] font-medium text-(--c-text) aria-disabled:opacity-40';

export function EpisodePagination({ page, pageCount, onPageChange }: EpisodePaginationProps) {
  if (pageCount <= 1) return null;

  return (
    <nav aria-label="Episode pages" className="flex flex-wrap items-center justify-center gap-2">
      <button
        type="button"
        aria-label="Previous episode page"
        aria-disabled={page <= 1}
        onClick={() => {
          if (page > 1) onPageChange(page - 1);
        }}
        className={buttonClass}
      >
        <ChevronLeft aria-hidden="true" className="size-4 shrink-0" />
        Previous
      </button>
      <span aria-live="polite" className="whitespace-nowrap text-[13px] tabular-nums text-(--c-label)/75">
        Page {page} of {pageCount}
      </span>
      <button
        type="button"
        aria-label="Next episode page"
        aria-disabled={page >= pageCount}
        onClick={() => {
          if (page < pageCount) onPageChange(page + 1);
        }}
        className={buttonClass}
      >
        Next
        <ChevronRight aria-hidden="true" className="size-4 shrink-0" />
      </button>
    </nav>
  );
}
