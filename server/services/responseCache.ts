import { runInBackground } from './background.js';

interface Entry<T> {
  value: T;
  freshUntil: number;
  staleUntil: number;
}

interface Options<T> {
  ttlMs: number;
  staleMs: number;
  /** Lets callers cache degraded results (e.g. mock fallbacks) for less time. */
  ttlFor?: (value: T) => number;
}

const MAX_ENTRIES = 200;

/**
 * Small in-memory stale-while-revalidate cache with in-flight de-duplication.
 *  - fresh hit: returned immediately
 *  - stale hit: returned immediately, refreshed in the background
 *  - miss: loaded once even if many identical requests arrive together
 * Errors are never cached.
 */
export function createSwrCache<T>() {
  const entries = new Map<string, Entry<T>>();
  const inflight = new Map<string, Promise<T>>();

  const load = (key: string, loader: () => Promise<T>, opts: Options<T>): Promise<T> => {
    const existing = inflight.get(key);
    if (existing) return existing;

    const promise = loader()
      .then((value) => {
        const now = Date.now();
        const ttl = opts.ttlFor ? opts.ttlFor(value) : opts.ttlMs;
        if (entries.size >= MAX_ENTRIES) {
          const oldest = entries.keys().next().value;
          if (oldest !== undefined) entries.delete(oldest);
        }
        entries.delete(key);
        entries.set(key, { value, freshUntil: now + ttl, staleUntil: now + ttl + opts.staleMs });
        return value;
      })
      .finally(() => inflight.delete(key));

    inflight.set(key, promise);
    return promise;
  };

  return {
    async get(key: string, loader: () => Promise<T>, opts: Options<T>): Promise<T> {
      const hit = entries.get(key);
      const now = Date.now();
      if (hit && hit.freshUntil > now) return hit.value;
      if (hit && hit.staleUntil > now) {
        runInBackground(load(key, loader, opts));
        return hit.value;
      }
      return load(key, loader, opts);
    },
    clear(): void {
      entries.clear();
      inflight.clear();
    },
  };
}
