import { PlayPoolMark } from './PlayPoolLogo';

interface BrandLoaderProps {
  size?: number;
  label?: string;
  className?: string;
}

/**
 * PlayPool loading state: the app mark floats on the water while pool ripples expand from it,
 * echoing the concentric rings in the logo itself. Compositor-only (transform + opacity).
 */
export function BrandLoader({ size = 52, label, className = '' }: BrandLoaderProps) {
  const stage = Math.round(size * 2.6);
  return (
    <div role="status" aria-live="polite" className={`flex flex-col items-center gap-3 ${className}`}>
      <div
        className="relative flex items-center justify-center"
        style={{ width: stage, height: stage }}
      >
        <span
          aria-hidden="true"
          className="hig-loader-glow absolute rounded-full bg-(--c-primary)/30 blur-2xl"
          style={{ width: size * 1.5, height: size * 1.5 }}
        />
        {[0, 1, 2].map((i) => (
          <span
            key={i}
            aria-hidden="true"
            className="hig-loader-ring absolute rounded-full border border-(--c-accent)/50"
            style={{ width: size * 1.15, height: size * 1.15, animationDelay: `${i * 0.7}s` }}
          />
        ))}
        <div className="hig-loader-mark relative drop-shadow-[0_8px_18px_rgba(14,116,184,0.45)]">
          <PlayPoolMark size={size} />
        </div>
      </div>
      <p className="text-[13px] font-medium tracking-[-0.01em] text-(--c-sub)/70">
        {label ?? <span className="sr-only">Loading</span>}
      </p>
    </div>
  );
}

/** Three-dot wave for small inline spots such as search fields. */
export function BrandDots({ className = '' }: { className?: string }) {
  return (
    <span role="status" aria-label="Loading" className={`inline-flex items-center gap-[3px] ${className}`}>
      {[0, 1, 2].map((i) => (
        <span
          key={i}
          className="hig-loader-dot h-1.5 w-1.5 rounded-full bg-(--c-accent)"
          style={{ animationDelay: `${i * 0.16}s` }}
        />
      ))}
    </span>
  );
}

/** Full-area loader used while a route chunk or page data is loading. */
export function PageLoader({ label }: { label?: string }) {
  return (
    <div className="hig-view-fade flex min-h-[60vh] items-center justify-center">
      <BrandLoader label={label} />
    </div>
  );
}
