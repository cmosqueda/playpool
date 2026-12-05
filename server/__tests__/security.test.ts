import { describe, expect, it } from 'vitest';
import {
  createRateLimiter,
  isAllowedEmbedUrl,
  isPrivateIp,
  isSafeHlsUrl,
  sanitizePositiveInt,
} from '../security/adShield.js';

describe('isPrivateIp', () => {
  it.each([
    '127.0.0.1',
    '10.1.2.3',
    '172.16.0.1',
    '172.31.255.255',
    '192.168.1.1',
    '169.254.169.254',
    '100.64.0.1',
    '0.0.0.0',
    '224.0.0.1',
    '::1',
    '::',
    '::ffff:127.0.0.1',
    '::ffff:7f00:1',
    '::ffff:a9fe:a9fe',
    'fc00::1',
    'fd12:3456::1',
    'fe80::1',
    'ff02::1',
    '64:ff9b::7f00:1',
    '2002:7f00:1::1',
    'not-an-ip',
  ])('blocks %s', (ip) => {
    expect(isPrivateIp(ip)).toBe(true);
  });

  it.each(['8.8.8.8', '1.1.1.1', '172.32.0.1', '2606:4700:4700::1111', '::ffff:8.8.8.8'])(
    'allows %s',
    (ip) => {
      expect(isPrivateIp(ip)).toBe(false);
    }
  );
});

describe('isSafeHlsUrl', () => {
  it.each([
    'http://localhost/a.m3u8',
    'http://127.0.0.1/a.m3u8',
    'http://2130706433/a.m3u8',
    'http://0x7f.1/a.m3u8',
    'http://[::1]/a.m3u8',
    'http://[::ffff:127.0.0.1]/a.m3u8',
    'http://169.254.169.254/latest/meta-data',
    'http://intranet/a.m3u8',
    'http://printer.local/a.m3u8',
    'http://foo.localhost/a.m3u8',
    'https://user:pass@example.com/a.m3u8',
    'ftp://example.com/a.m3u8',
    'file:///etc/passwd',
    'javascript:alert(1)',
    'garbage',
  ])('rejects %s', (url) => {
    expect(isSafeHlsUrl(url)).toBe(false);
  });

  it.each([
    'https://cdn.example.com/a.m3u8',
    'http://example.com:8080/a.m3u8',
    'https://fc-cdn.example.com/a.m3u8',
    'https://fd.example.org/a.m3u8',
    'https://8.8.8.8/a.m3u8',
  ])('accepts %s', (url) => {
    expect(isSafeHlsUrl(url)).toBe(true);
  });
});

describe('isAllowedEmbedUrl', () => {
  it('only allows https URLs on allowlisted origins', () => {
    expect(isAllowedEmbedUrl('https://vidlink.pro/movie/1')).toBe(true);
    expect(isAllowedEmbedUrl('http://vidlink.pro/movie/1')).toBe(false);
    expect(isAllowedEmbedUrl('https://vidlink.pro.evil.com/movie/1')).toBe(false);
    expect(isAllowedEmbedUrl('https://evil.com/?u=https://vidlink.pro')).toBe(false);
  });
});

describe('sanitizePositiveInt', () => {
  it('falls back for invalid or out-of-range values', () => {
    expect(sanitizePositiveInt('5', 1, 10)).toBe(5);
    expect(sanitizePositiveInt('0', 1, 10)).toBe(1);
    expect(sanitizePositiveInt('-3', 1, 10)).toBe(1);
    expect(sanitizePositiveInt('11', 1, 10)).toBe(1);
    expect(sanitizePositiveInt('1.5', 1, 10)).toBe(1);
    expect(sanitizePositiveInt('abc', 7, 10)).toBe(7);
    expect(sanitizePositiveInt(undefined, 2, 10)).toBe(2);
  });
});

describe('createRateLimiter', () => {
  const run = (limiter: ReturnType<typeof createRateLimiter>, ip: string, path = '/x') => {
    let status = 200;
    let nexted = false;
    const res = {
      setHeader() {},
      status(code: number) {
        status = code;
        return this;
      },
      json() {},
    };
    limiter({ ip, path } as never, res as never, () => {
      nexted = true;
    });
    return { status, nexted };
  };

  it('blocks per IP after max and isolates other IPs', () => {
    const limiter = createRateLimiter({ windowMs: 60_000, max: 2 });
    expect(run(limiter, 'a').nexted).toBe(true);
    expect(run(limiter, 'a').nexted).toBe(true);
    expect(run(limiter, 'a')).toEqual({ status: 429, nexted: false });
    expect(run(limiter, 'b').nexted).toBe(true);
  });

  it('honors skip()', () => {
    const limiter = createRateLimiter({
      windowMs: 60_000,
      max: 1,
      skip: (req) => req.path === '/free',
    });
    for (let i = 0; i < 5; i++) expect(run(limiter, 'a', '/free').nexted).toBe(true);
  });
});
