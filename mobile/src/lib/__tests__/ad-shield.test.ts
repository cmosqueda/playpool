import { describe, expect, it } from 'vitest';
import { AD_SHIELD_SCRIPT } from '../ad-shield';

describe('ad shield script', () => {
  it('is valid JavaScript and free of template leftovers', () => {
    expect(() => new Function(AD_SHIELD_SCRIPT)).not.toThrow();
    expect(AD_SHIELD_SCRIPT).not.toContain('${');
    expect(AD_SHIELD_SCRIPT).toContain('doubleclick.net');
  });
});
