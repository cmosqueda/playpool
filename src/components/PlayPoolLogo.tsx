import { useId } from 'react';

interface PlayPoolMarkProps {
  size?: number;
  className?: string;
}

/**
 * PlayPool App Icon / Emblem
 * Apple HIG flat & frosted dark-matte squircle featuring concentric pool ripples
 * framing an optically centered rounded Play mark.
 */
export function PlayPoolMark({ size = 28, className = '' }: PlayPoolMarkProps) {
  const uid = useId().replace(/:/g, '');
  const bgId = `pp-bg-${uid}`;
  const rimId = `pp-rim-${uid}`;
  const playId = `pp-play-${uid}`;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 512 512"
      fill="none"
      aria-hidden="true"
      className={`shrink-0 ${className}`}
    >
      <defs>
        <linearGradient id={bgId} x1="64" y1="16" x2="448" y2="496" gradientUnits="userSpaceOnUse">
          <stop offset="0%" style={{ stopColor: 'var(--c-logo-a)' }} />
          <stop offset="48%" style={{ stopColor: 'var(--c-logo-b)' }} />
          <stop offset="100%" style={{ stopColor: 'var(--c-logo-c)' }} />
        </linearGradient>
        <linearGradient id={rimId} x1="256" y1="18" x2="256" y2="494" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#E0F7FF" stopOpacity="0.52" />
          <stop offset="50%" stopColor="#7DD3FC" stopOpacity="0.18" />
          <stop offset="100%" stopColor="#38BDF8" stopOpacity="0.10" />
        </linearGradient>
        <linearGradient id={playId} x1="256" y1="160" x2="256" y2="352" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFFFFF" />
          <stop offset="100%" stopColor="#D8F3FF" />
        </linearGradient>
      </defs>

      <rect x="16" y="16" width="480" height="480" rx="112" fill={`url(#${bgId})`} />
      <rect x="20" y="20" width="472" height="472" rx="108" stroke={`url(#${rimId})`} strokeWidth="6" />

      <circle cx="256" cy="256" r="184" fill="#FFFFFF" fillOpacity="0.08" />
      <circle cx="256" cy="256" r="184" stroke="#FFFFFF" strokeOpacity="0.22" strokeWidth="7" />
      <circle cx="256" cy="256" r="136" fill="#FFFFFF" fillOpacity="0.13" />
      <circle cx="256" cy="256" r="136" stroke="#FFFFFF" strokeOpacity="0.34" strokeWidth="7" />

      <path
        d="M 142 184 A 136 136 0 0 1 282 122"
        stroke="#FFFFFF"
        strokeOpacity="0.58"
        strokeWidth="8"
        strokeLinecap="round"
      />
      <path
        d="M 370 328 A 136 136 0 0 1 230 390"
        stroke="#FFFFFF"
        strokeOpacity="0.28"
        strokeWidth="7"
        strokeLinecap="round"
      />

      <path
        d="M 206 186 L 206 326 Q 206 350 226.7 337.8 L 345.3 268.2 Q 366 256 345.3 243.8 L 226.7 174.2 Q 206 162 206 186 Z"
        fill={`url(#${playId})`}
      />
    </svg>
  );
}

interface PlayPoolLogoProps {
  size?: 'sm' | 'md' | 'lg';
  showMark?: boolean;
  className?: string;
}

const SIZE_PRESETS = {
  sm: {
    mark: 20,
    gap: 'gap-1.5',
    text: 'text-[13px]',
    ringW: 19,
    ringH: 10,
    ringOffset: 'translate-y-[0.5px]',
  },
  md: {
    mark: 30,
    gap: 'gap-2.5',
    text: 'text-[17px]',
    ringW: 24,
    ringH: 13,
    ringOffset: 'translate-y-[0.5px]',
  },
  lg: {
    mark: 40,
    gap: 'gap-3',
    text: 'text-[22px]',
    ringW: 31,
    ringH: 17,
    ringOffset: 'translate-y-[1px]',
  },
} as const;

/**
 * PlayPool Horizontal Logotype Lockup
 * Combines the PlayPool squircle mark with the bespoke "PlayPool" wordmark
 * featuring twin interlocking pool-ripple rings for the double "oo".
 */
export function PlayPoolLogo({
  size = 'md',
  showMark = true,
  className = '',
}: PlayPoolLogoProps) {
  const preset = SIZE_PRESETS[size];

  return (
    <span
      aria-label="PlayPool"
      className={`inline-flex select-none items-center ${preset.gap} ${className}`}
    >
      {showMark && <PlayPoolMark size={preset.mark} />}
      <span
        aria-hidden="true"
        className={`inline-flex items-baseline leading-none ${preset.text}`}
      >
        <span className="font-bold tracking-[-0.035em] text-(--c-text)">Play</span>
        <span className="ml-[0.5px] font-medium tracking-[-0.025em] text-(--c-accent-soft)/90">P</span>
        <svg
          width={preset.ringW}
          height={preset.ringH}
          viewBox="0 0 46 24"
          fill="none"
          className={`mx-[0.5px] inline-block self-center ${preset.ringOffset}`}
        >
          <circle cx="13.5" cy="12" r="8.2" style={{ stroke: 'var(--c-logo-ring)' }} strokeWidth="3.2" />
          <circle cx="31.5" cy="12" r="8.2" style={{ stroke: 'var(--c-primary)' }} strokeWidth="3.2" />
          <circle cx="31.5" cy="12" r="2.4" fill="#99F6E4" fillOpacity="0.85" />
        </svg>
        <span className="font-medium tracking-[-0.02em] text-(--c-accent-soft)/90">l</span>
      </span>
    </span>
  );
}
