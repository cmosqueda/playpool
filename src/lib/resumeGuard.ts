/** A report this close before the resume point counts as having resumed. */
const RESUME_TOLERANCE_SECONDS = 30;
/** Watching this long somewhere earlier means the viewer really is rewatching. */
const REWATCH_SECONDS = 120;
/** A bigger step between two reports is a seek, not playback. */
const MAX_PLAYBACK_STEP_SECONDS = 15;

/**
 * Protects a saved position from a player that ignores the resume time and starts at 0:00.
 * Returns a check that says whether a reported position may be saved.
 */
export function createResumeGuard(resumeAt: number): (seconds: number) => boolean {
  let released = resumeAt <= 0;
  let watched = 0;
  let previous: number | null = null;

  return (seconds) => {
    if (released) return true;
    const step = previous === null ? 0 : seconds - previous;
    previous = seconds;
    if (step > 0 && step <= MAX_PLAYBACK_STEP_SECONDS) watched += step;
    released = seconds >= resumeAt - RESUME_TOLERANCE_SECONDS || watched >= REWATCH_SECONDS;
    return released;
  };
}
