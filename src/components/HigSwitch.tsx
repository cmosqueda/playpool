interface HigSwitchProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  ariaLabel?: string;
}

export function HigSwitch({ checked, onChange, ariaLabel }: HigSwitchProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-[28px] w-[48px] shrink-0 cursor-pointer items-center rounded-full p-[2px] transition-colors duration-200 ${
        checked
          ? 'bg-(--c-primary) ring-1 ring-(--c-accent)/40'
          : 'bg-(--c-accent)/[0.16] ring-1 ring-(--c-line)/[0.15]'
      }`}
    >
      <span
        className={`h-[24px] w-[24px] rounded-full bg-white shadow-sm transition-transform duration-200 ease-[cubic-bezier(0.22,1.08,0.36,1)] ${
          checked ? 'translate-x-[20px]' : 'translate-x-0'
        }`}
      />
    </button>
  );
}
