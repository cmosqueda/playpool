import { useRef } from 'react';
import { Search, X } from 'lucide-react';

interface EpisodeSearchProps {
  value: string;
  onChange: (value: string) => void;
}

export function EpisodeSearch({ value, onChange }: EpisodeSearchProps) {
  const inputRef = useRef<HTMLInputElement>(null);

  return (
    <div className="relative min-w-0">
      <Search aria-hidden="true" className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-(--c-label)/65" />
      <input
        ref={inputRef}
        type="search"
        aria-label="Search episodes"
        placeholder="Title or number"
        autoComplete="off"
        enterKeyHint="search"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Escape' && value) {
            event.preventDefault();
            event.stopPropagation();
            onChange('');
          }
        }}
        className={`hig-input h-11 w-full rounded-[10px] pl-9 text-[16px] [&::-webkit-search-cancel-button]:hidden ${
          value ? 'pr-11' : 'pr-2'
        }`}
      />
      {value && (
        <button
          type="button"
          aria-label="Clear episode search"
          onClick={() => {
            onChange('');
            inputRef.current?.focus({ preventScroll: true });
          }}
          className="absolute top-0 right-0 grid size-11 place-items-center rounded-[10px] text-(--c-label)/75 hover:text-(--c-white)"
        >
          <X aria-hidden="true" className="size-4" />
        </button>
      )}
    </div>
  );
}
