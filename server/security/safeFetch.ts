import dns from 'node:dns';
import http from 'node:http';
import https from 'node:https';
import type { IncomingMessage } from 'node:http';
import { isPrivateIp, isSafeHlsUrl } from './adShield.js';

export class SafeFetchError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SafeFetchError';
  }
}

/**
 * DNS lookup that drops private/reserved addresses. Because the socket connects
 * to the address returned here, DNS-rebinding between "check" and "connect" is impossible.
 */
function safeLookup(
  hostname: string,
  options: dns.LookupOptions,
  callback: (
    err: NodeJS.ErrnoException | null,
    address: string | dns.LookupAddress[],
    family?: number
  ) => void
): void {
  dns.lookup(hostname, { ...options, all: true }, (err, addresses) => {
    if (err) {
      callback(err, '', 0);
      return;
    }
    const allowed = (addresses as dns.LookupAddress[]).filter((a) => !isPrivateIp(a.address));
    if (allowed.length === 0) {
      const blocked = new SafeFetchError('Destination resolves to a disallowed address.');
      callback(blocked as NodeJS.ErrnoException, '', 0);
      return;
    }
    if (options.all) callback(null, allowed);
    else callback(null, allowed[0].address, allowed[0].family);
  });
}

function requestOnce(
  url: string,
  headers: Record<string, string>,
  signal: AbortSignal
): Promise<IncomingMessage> {
  return new Promise((resolve, reject) => {
    const target = new URL(url);
    const transport = target.protocol === 'https:' ? https : http;
    const req = transport.request(
      target,
      { method: 'GET', headers, lookup: safeLookup, signal },
      resolve
    );
    req.on('error', reject);
    req.end();
  });
}

export interface SafeResponse {
  status: number;
  headers: IncomingMessage['headers'];
  stream: IncomingMessage;
  url: string;
}

/** GET with SSRF protection: revalidates every redirect hop and every resolved IP. */
export async function safeRequest(
  rawUrl: string,
  options: { headers: Record<string, string>; signal: AbortSignal; maxRedirects?: number }
): Promise<SafeResponse> {
  const maxRedirects = options.maxRedirects ?? 4;
  let current = rawUrl;

  for (let hop = 0; hop <= maxRedirects; hop++) {
    if (!isSafeHlsUrl(current)) throw new SafeFetchError('Disallowed destination URL.');

    const res = await requestOnce(current, options.headers, options.signal);
    const status = res.statusCode ?? 0;
    const location = res.headers.location;

    if (status >= 300 && status < 400 && location) {
      res.resume();
      current = new URL(location, current).toString();
      continue;
    }
    return { status, headers: res.headers, stream: res, url: current };
  }
  throw new SafeFetchError('Too many redirects.');
}

export async function readTextLimited(stream: IncomingMessage, maxBytes: number): Promise<string> {
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of stream) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buf.length;
    if (total > maxBytes) {
      stream.destroy();
      throw new SafeFetchError('Upstream response too large.');
    }
    chunks.push(buf);
  }
  return Buffer.concat(chunks).toString('utf8');
}
