import { describe, expect, it } from 'vitest';
import { createResumeGuard } from '../resumeGuard';

describe('createResumeGuard', () => {
  it('allows everything when there is nothing to resume', () => {
    expect(createResumeGuard(0)(5)).toBe(true);
  });

  it('holds back a player that restarted at 0:00', () => {
    const canSave = createResumeGuard(1800);
    expect([5, 10, 15].map(canSave)).toEqual([false, false, false]);
  });

  it('allows saving once playback reaches the resume point, including later rewinds', () => {
    const canSave = createResumeGuard(1800);
    expect(canSave(1795)).toBe(true);
    expect(canSave(60)).toBe(true);
  });

  it('accepts a rewatch after two minutes of real playback', () => {
    const canSave = createResumeGuard(1800);
    for (let second = 5; second < 125; second += 5) expect(canSave(second)).toBe(false);
    expect(canSave(125)).toBe(true);
  });

  it('does not count seeks as watching', () => {
    const canSave = createResumeGuard(1800);
    expect([5, 600, 10, 900].map(canSave)).toEqual([false, false, false, false]);
  });
});
