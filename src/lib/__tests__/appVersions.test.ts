import { afterEach, describe, expect, it, vi } from 'vitest';
import { compareAndroidVersions, fetchAndroidVersion, fetchWebVersion } from '../appVersions';

vi.mock('../apiUrl', () => ({ buildApiUrl: (path: string) => `https://example.com${path}` }));

afterEach(() => vi.unstubAllGlobals());

describe('release checks', () => {
  it('bypasses the HTTP cache when checking the current web deployment', async () => {
    const build = { version: '1.1.0', builtAt: 123456789 };
    const fetchMock = vi.fn().mockResolvedValue(Response.json(build));
    vi.stubGlobal('fetch', fetchMock);

    await expect(fetchWebVersion()).resolves.toEqual(build);
    expect(fetchMock).toHaveBeenCalledWith('https://example.com/version.json', expect.objectContaining({ cache: 'no-store' }));
  });

  it('only reports an Android release once the Capacitor APK has been uploaded', async () => {
    vi.stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce(Response.json({ tag_name: 'mobile-v1.0.0', assets: [] }))
      .mockResolvedValueOnce(Response.json({ tag_name: 'android-v1.1.0', assets: [] }))
      .mockResolvedValueOnce(Response.json({ tag_name: 'android-v1.1.0', assets: [{ name: 'PlayPool-Android.apk', state: 'uploaded' }] })));

    await expect(fetchAndroidVersion()).resolves.toBeNull();
    await expect(fetchAndroidVersion()).resolves.toBeNull();
    await expect(fetchAndroidVersion()).resolves.toBe('1.1.0');
  });

  it('compares Android version components numerically', () => {
    expect(compareAndroidVersions('1.10.0', '1.9.9')).toBeGreaterThan(0);
    expect(compareAndroidVersions('1.1.0', '1.1.0')).toBe(0);
    expect(compareAndroidVersions('1.1.0', '2.0.0')).toBeLessThan(0);
  });
});
