import type { EpisodeOrder } from '@/lib/episodes';

interface EpisodeOrderSelectProps {
  value: EpisodeOrder;
  onChange: (order: EpisodeOrder) => void;
}

export function EpisodeOrderSelect({ value, onChange }: EpisodeOrderSelectProps) {
  return (
    <select
      aria-label="Episode order"
      value={value}
      onChange={(event) => onChange(event.target.value === 'newest' ? 'newest' : 'oldest')}
      className="hig-input h-11 shrink-0 rounded-[10px] px-2 text-[13px] font-medium"
    >
      <option value="oldest" className="bg-(--c-surface)">Oldest first</option>
      <option value="newest" className="bg-(--c-surface)">Newest first</option>
    </select>
  );
}
