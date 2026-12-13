/**
 * Android back-button stack. Overlays that aren't routes (like the player) register here so the hardware
 * back button closes them before it navigates, and the most recently opened one is closed first.
 */
const handlers: Array<() => void> = [];

export function registerBackHandler(handler: () => void): () => void {
  handlers.push(handler);
  return () => {
    const i = handlers.lastIndexOf(handler);
    if (i !== -1) handlers.splice(i, 1);
  };
}

/** Runs the newest handler. Returns false when nothing is open, so the caller navigates instead. */
export function handleBackButton(): boolean {
  const handler = handlers[handlers.length - 1];
  if (!handler) return false;
  handler();
  return true;
}
