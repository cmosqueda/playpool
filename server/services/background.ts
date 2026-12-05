import { waitUntil } from '@vercel/functions';

/**
 * Runs best-effort work after the response is sent. On Vercel, waitUntil keeps the
 * function alive until the promise settles; elsewhere it is a no-op and the already-started
 * promise simply completes on the long-lived Node process.
 */
export function runInBackground(task: Promise<unknown>): void {
  const guarded = task.catch((err) => {
    console.warn('[background] Task failed:', err instanceof Error ? err.message : err);
  });
  try {
    waitUntil(guarded);
  } catch {
    // Not running in a Vercel invocation context.
  }
}
