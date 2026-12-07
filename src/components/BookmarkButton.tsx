import { useState } from 'react';
import { Bookmark } from 'lucide-react';
import { toast } from '@/lib/toast';

interface BookmarkButtonProps {
  saved: boolean;
  label: string;
  onToggle: () => Promise<void>;
  toolbar?: boolean;
}

export function BookmarkButton({ saved, label, onToggle, toolbar = false }: BookmarkButtonProps) {
  const [pending, setPending] = useState(false);

  const toggle = async () => {
    if (pending) return;
    setPending(true);
    try {
      await onToggle();
    } catch {
      toast.error('Could not update bookmark');
    } finally {
      setPending(false);
    }
  };

  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={saved}
      aria-disabled={pending}
      onClick={() => void toggle()}
      className={`hig-press grid size-11 shrink-0 place-items-center rounded-full focus-visible:outline-2 focus-visible:outline-(--c-accent) ${
        toolbar ? 'hig-pill sm:size-9' : 'hover:bg-white/[0.08]'
      } ${saved ? 'text-(--c-accent)' : toolbar ? 'text-(--c-white)' : 'text-(--c-label)/70'}`}
    >
      <Bookmark aria-hidden="true" className={`size-4 ${saved ? 'fill-current' : ''}`} />
    </button>
  );
}
