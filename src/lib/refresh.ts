export const REFRESH_EVENT = 'playpool:refresh';

const FRESH_WINDOW_MS = 4000;
let freshUntil = 0;

/** True for a few seconds after a manual refresh so requests skip the browser's HTTP cache. */
export function shouldBypassHttpCache(): boolean {
  return Date.now() < freshUntil;
}

/**
 * Asks every cache in the app to drop its data. Modules that keep their own caches listen for
 * REFRESH_EVENT; the caller then remounts the current page so it fetches again. The URL, filters
 * and navigation history are untouched.
 */
export function triggerRefresh(): void {
  freshUntil = Date.now() + FRESH_WINDOW_MS;
  window.dispatchEvent(new Event(REFRESH_EVENT));
}
