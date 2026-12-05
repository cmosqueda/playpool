import type { Request, Response } from 'express';
import { isAllowedEmbedUrl } from './adShield.js';

/**
 * Known ad-network, popunder, malvertising, and anti-adblock/anti-devtool domains
 * frequently loaded inside third-party video embed iframes.
 */
export const AD_DOMAIN_PATTERNS: readonly string[] = [
  'doubleclick.net',
  'googlesyndication.com',
  'googleadservices.com',
  'adservice.google.',
  'popads.net',
  'popcash.net',
  'propellerads.com',
  'propellerclick.com',
  'monetag.com',
  'alwingulla.com',
  'glizauvo.net',
  'dolohen.com',
  'upskittyan.com',
  'exoclick.com',
  'exosrv.com',
  'realsrv.com',
  'tsyndicate.com',
  'juicyads.com',
  'trafficjunky.net',
  'trafficstars.com',
  'adsterra.com',
  'highperformanceformat.com',
  'profitablegate',
  'effectivegate',
  'topcreativeformat.com',
  'acscdn.com',
  'hilltopads.net',
  'hilltopads.com',
  'onclickperformance.com',
  'onclickalgo.com',
  'onclickmax.com',
  'clickadu.com',
  'admaven.com',
  'adcash.com',
  'galaksion.com',
  'pushame.com',
  'pushwoosh.com',
  'taboola.com',
  'outbrain.com',
  'mgid.com',
  'revcontent.com',
  'pubmatic.com',
  'openx.net',
  'rubiconproject.com',
  'criteo.com',
  'amazon-adsystem.com',
  'histats.com',
  'statcounter.com',
  'mc.yandex.ru',
  'dtscout.com',
  'whos.amung.us',
  'bidgear.com',
  'bidvertiser.com',
  'adskeeper.com',
  'adspyglass.com',
  'plugrush.com',
  'ero-advertising.com',
  'chaturbate.com',
  'stripchat.com',
  'bongacams.com',
  '1xbet',
  'melbet',
  'betway',
  'stake.com',
  'disable-devtool',
  'devtools-detector',
  'fuckadblock',
  'blockadblock',
  'adblockplus',
  'cdn-cgi/rum',
  'cloudflareinsights.com',
];

export const AD_PATH_PATTERNS: readonly string[] = [
  '/popunder',
  '/pop.js',
  '/pops/',
  '/vast',
  '/vpaid',
  '/preroll',
  '/adserver',
  '/ad_banner',
  '/banner_ad',
  '/antiadblock',
  'disable-devtool',
  'devtools-detector',
  'invoke.js',
  'atoptions',
];

const INLINE_AD_SIGNATURES: readonly RegExp[] = [
  /\bdisableDevtool\b/i,
  /\bDisableDevtool\b/i,
  /\bdevtoolsDetector\b/i,
  /\bfuckAdBlock\b/i,
  /\bblockAdBlock\b/i,
  /\batOptions\s*=\s*\{/i,
  /popads\.net|popcash\.net|acscdn\.com|highperformanceformat|adsterra|propellerads|monetag|onclickalgo|hilltopads/i,
  /document\.write\s*\(\s*['"][^'"]*(?:doubleclick|popads|adsterra|exoclick|histats)/i,
];

const CLOUDFLARE_CHALLENGE_SIGNATURES: readonly RegExp[] = [
  /cf-browser-verification/i,
  /cdn-cgi\/challenge-platform/i,
  /<title>\s*Just a moment\.\.\.\s*<\/title>/i,
  /<title>\s*Attention Required!\s*\|\s*Cloudflare\s*<\/title>/i,
  /challenges\.cloudflare\.com\/turnstile/i,
];

function isPrivateOrUnsafeHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  if (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === '0.0.0.0' ||
    host === '::1' ||
    host === '[::1]' ||
    host.startsWith('10.') ||
    host.startsWith('192.168.') ||
    host.startsWith('169.254.') ||
    host.endsWith('.local') ||
    host.endsWith('.internal')
  ) {
    return true;
  }
  if (/^172\.(1[6-9]|2\d|3[0-1])\./.test(host)) {
    return true;
  }
  return false;
}

export function isBlockedAdUrl(rawUrl: string): boolean {
  const lower = rawUrl.toLowerCase();
  for (const domain of AD_DOMAIN_PATTERNS) {
    if (lower.includes(domain)) return true;
  }
  for (const pathPart of AD_PATH_PATTERNS) {
    if (lower.includes(pathPart)) return true;
  }
  return false;
}

export function isCloudflareChallengeHtml(html: string): boolean {
  return CLOUDFLARE_CHALLENGE_SIGNATURES.some((re) => re.test(html));
}

function buildInjectedShieldScript(providerOrigin: string, initialStrippedCount: number): string {
  const serializedDomains = JSON.stringify(AD_DOMAIN_PATTERNS);
  const serializedPaths = JSON.stringify(AD_PATH_PATTERNS);
  const serializedOrigin = JSON.stringify(providerOrigin);

  return `<style id="playpool-shield-css">
  [id*="ad-banner"], [class*="ad-banner"], [id*="ad_banner"], [class*="ad_banner"],
  [id*="popunder"], [class*="popunder"], [id*="ad-overlay"], [class*="ad-overlay"],
  .ad-container, .ads-wrapper, .video-ad-overlay, .vast-blocker,
  iframe[src*="doubleclick"], iframe[src*="googlesyndication"],
  iframe[src*="exoclick"], iframe[src*="popads"], iframe[src*="adsterra"],
  iframe[src*="hilltopads"], iframe[src*="monetag"], iframe[src*="chaturbate"] {
    display: none !important;
    visibility: hidden !important;
    pointer-events: none !important;
    width: 0 !important;
    height: 0 !important;
  }
</style>
<script id="playpool-shield-runtime">
(function() {
  'use strict';
  if (window.__PLAYPOOL_SHIELD_ACTIVE__) return;
  window.__PLAYPOOL_SHIELD_ACTIVE__ = true;

  var AD_DOMAINS = ${serializedDomains};
  var AD_PATHS = ${serializedPaths};
  var PROVIDER_ORIGIN = ${serializedOrigin};
  var pendingCounts = { scripts: ${initialStrippedCount}, requests: 0, popups: 0, overlays: 0 };
  var flushTimer = null;

  function emit(payload) {
    try {
      if (window.parent && window.parent !== window) {
        window.parent.postMessage(payload, '*');
      }
    } catch (_) {}
  }

  function flushStats() {
    flushTimer = null;
    var total = pendingCounts.scripts + pendingCounts.requests + pendingCounts.popups + pendingCounts.overlays;
    if (total <= 0) return;
    emit({
      type: 'PLAYPOOL_SHIELD_TELEMETRY',
      providerOrigin: PROVIDER_ORIGIN,
      counts: {
        scripts: pendingCounts.scripts,
        requests: pendingCounts.requests,
        popups: pendingCounts.popups,
        overlays: pendingCounts.overlays
      }
    });
    pendingCounts.scripts = 0;
    pendingCounts.requests = 0;
    pendingCounts.popups = 0;
    pendingCounts.overlays = 0;
  }

  function recordBlock(kind) {
    if (pendingCounts[kind] !== undefined) {
      pendingCounts[kind] += 1;
    }
    if (!flushTimer) {
      flushTimer = setTimeout(flushStats, 250);
    }
  }

  // Emit initial server-stripped count right away
  if (${initialStrippedCount} > 0) {
    flushTimer = setTimeout(flushStats, 120);
  }

  // 1. Safe in-memory Storage shim for opaque-origin sandboxed execution
  function makeMemoryStorage() {
    var store = Object.create(null);
    return {
      getItem: function(k) { return Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null; },
      setItem: function(k, v) { store[String(k)] = String(v); },
      removeItem: function(k) { delete store[String(k)]; },
      clear: function() { store = Object.create(null); },
      key: function(i) { var keys = Object.keys(store); return keys[i] || null; },
      get length() { return Object.keys(store).length; }
    };
  }
  ['localStorage', 'sessionStorage'].forEach(function(name) {
    try {
      var test = window[name];
      void test.length;
    } catch (_) {
      try {
        Object.defineProperty(window, name, {
          configurable: true,
          enumerable: true,
          value: makeMemoryStorage()
        });
      } catch (__) {}
    }
  });

  // Safe document.cookie & History API shims for opaque-origin SPAs
  try {
    void document.cookie;
  } catch (_) {
    try {
      var memCookie = '';
      Object.defineProperty(document, 'cookie', {
        configurable: true,
        get: function() { return memCookie; },
        set: function(v) { memCookie = String(v || ''); }
      });
    } catch (__) {}
  }

  ['pushState', 'replaceState'].forEach(function(fn) {
    try {
      var orig = history[fn];
      if (typeof orig === 'function') {
        history[fn] = function() {
          try { return orig.apply(this, arguments); } catch (_) { return undefined; }
        };
      }
    } catch (_) {}
  });

  function isAdUrl(raw) {
    if (!raw || typeof raw !== 'string') return false;
    var s = raw.toLowerCase();
    for (var i = 0; i < AD_DOMAINS.length; i++) {
      if (s.indexOf(AD_DOMAINS[i]) !== -1) return true;
    }
    for (var j = 0; j < AD_PATHS.length; j++) {
      if (s.indexOf(AD_PATHS[j]) !== -1) return true;
    }
    return false;
  }

  function isVastUrl(raw) {
    if (!raw || typeof raw !== 'string') return false;
    var s = raw.toLowerCase();
    return s.indexOf('vast') !== -1 || s.indexOf('vpaid') !== -1 || s.indexOf('preroll') !== -1;
  }

  // 2. Popup, Scareware & Notification Lock (with anti-detection fake window stub)
  function createFakePopupWindow(url) {
    var fakeLoc = { href: String(url || 'about:blank'), replace: function() {}, assign: function() {} };
    return {
      closed: false,
      opener: null,
      focus: function() {},
      blur: function() {},
      close: function() { this.closed = true; },
      postMessage: function() {},
      addEventListener: function() {},
      removeEventListener: function() {},
      location: fakeLoc,
      document: { write: function() {}, close: function() {}, open: function() {} }
    };
  }

  try {
    Object.defineProperty(window, 'open', {
      configurable: false,
      writable: false,
      value: function(url) {
        recordBlock('popups');
        return createFakePopupWindow(url);
      }
    });
  } catch (_) {
    window.open = function(url) {
      recordBlock('popups');
      return createFakePopupWindow(url);
    };
  }

  window.alert = function() { recordBlock('popups'); };
  window.confirm = function() { recordBlock('popups'); return false; };
  window.prompt = function() { recordBlock('popups'); return null; };

  if (typeof window.Notification !== 'undefined') {
    try {
      window.Notification.requestPermission = function() {
        recordBlock('popups');
        return Promise.resolve('denied');
      };
    } catch (_) {}
  }

  // Neutralize synthetic <a target="_blank">.click() popunder tricks
  var origAnchorClick = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function() {
    var href = this.getAttribute('href') || this.href || '';
    var target = (this.getAttribute('target') || '').toLowerCase();
    if (target === '_blank' || isAdUrl(href)) {
      recordBlock('popups');
      return;
    }
    return origAnchorClick.apply(this, arguments);
  };

  document.addEventListener('click', function(e) {
    var el = e.target;
    while (el && el !== document) {
      if (el.tagName === 'A') {
        var href = el.getAttribute('href') || '';
        var target = (el.getAttribute('target') || '').toLowerCase();
        if (target === '_blank' || isAdUrl(href)) {
          e.preventDefault();
          e.stopImmediatePropagation();
          recordBlock('popups');
          return;
        }
      }
      el = el.parentElement;
    }
  }, true);

  // 3. Network Interception (fetch, XHR, sendBeacon)
  if (typeof window.fetch === 'function') {
    var nativeFetch = window.fetch.bind(window);
    window.fetch = function(input, init) {
      var url = typeof input === 'string' ? input : (input && input.url) || '';
      if (isAdUrl(url)) {
        recordBlock('requests');
        if (isVastUrl(url)) {
          return Promise.resolve(new Response('<VAST version="3.0"></VAST>', {
            status: 200,
            headers: { 'Content-Type': 'application/xml' }
          }));
        }
        return Promise.resolve(new Response('', { status: 204 }));
      }
      return nativeFetch(input, init);
    };
  }

  if (typeof window.XMLHttpRequest === 'function') {
    var origOpen = XMLHttpRequest.prototype.open;
    var origSend = XMLHttpRequest.prototype.send;
    XMLHttpRequest.prototype.open = function(method, url) {
      this.__ppUrl = typeof url === 'string' ? url : String(url || '');
      this.__ppBlocked = isAdUrl(this.__ppUrl);
      if (this.__ppBlocked) {
        recordBlock('requests');
        return;
      }
      return origOpen.apply(this, arguments);
    };
    XMLHttpRequest.prototype.send = function() {
      if (this.__ppBlocked) {
        var self = this;
        setTimeout(function() {
          try {
            Object.defineProperty(self, 'readyState', { value: 4 });
            Object.defineProperty(self, 'status', { value: 200 });
            Object.defineProperty(self, 'responseText', { value: isVastUrl(self.__ppUrl) ? '<VAST version="3.0"></VAST>' : '' });
            if (typeof self.onreadystatechange === 'function') self.onreadystatechange();
            if (typeof self.onload === 'function') self.onload();
          } catch (_) {}
        }, 10);
        return;
      }
      return origSend.apply(this, arguments);
    };
  }

  if (navigator && typeof navigator.sendBeacon === 'function') {
    var origBeacon = navigator.sendBeacon.bind(navigator);
    navigator.sendBeacon = function(url, data) {
      if (isAdUrl(String(url || ''))) {
        recordBlock('requests');
        return true;
      }
      return origBeacon(url, data);
    };
  }

  // 4. Dynamic Script / Iframe Injection Guard
  var origSetAttr = Element.prototype.setAttribute;
  Element.prototype.setAttribute = function(name, value) {
    if (
      (this.tagName === 'SCRIPT' || this.tagName === 'IFRAME') &&
      String(name).toLowerCase() === 'src' &&
      isAdUrl(String(value || ''))
    ) {
      recordBlock('scripts');
      return;
    }
    return origSetAttr.apply(this, arguments);
  };

  function shouldBlockNode(node) {
    if (!node || node.nodeType !== 1) return false;
    var tag = node.tagName;
    if (tag === 'SCRIPT' || tag === 'IFRAME') {
      var src = node.getAttribute('src') || node.src || '';
      if (isAdUrl(src)) {
        recordBlock('scripts');
        return true;
      }
    }
    return false;
  }

  var origAppend = Node.prototype.appendChild;
  Node.prototype.appendChild = function(child) {
    if (shouldBlockNode(child)) return child;
    return origAppend.apply(this, arguments);
  };

  var origInsertBefore = Node.prototype.insertBefore;
  Node.prototype.insertBefore = function(child, ref) {
    if (shouldBlockNode(child)) return child;
    return origInsertBefore.apply(this, arguments);
  };

  // 5. Anti-Adblock & Anti-Devtool Neutralization
  var noop = function() {};
  var noopObj = { on: noop, check: noop, emitEvent: noop, setOption: noop, clearEvent: noop };
  ['DisableDevtool', 'disableDevtool', 'devtoolsDetector', 'fuckAdBlock', 'blockAdBlock', 'sniffAdBlock'].forEach(function(g) {
    try {
      Object.defineProperty(window, g, { configurable: true, writable: true, value: g.indexOf('AdBlock') !== -1 ? noopObj : noop });
    } catch (_) {}
  });

  // 6. Invisible Click-Trap Overlay Killer (MutationObserver)
  function isClickTrapOverlay(el) {
    if (!el || el.nodeType !== 1) return false;
    var tag = el.tagName;
    if (tag !== 'DIV' && tag !== 'A' && tag !== 'SPAN' && tag !== 'SECTION') return false;
    if (el.querySelector && el.querySelector('video, iframe, button, input, [role="slider"]')) return false;
    var cs = window.getComputedStyle(el);
    if (!cs) return false;
    if (cs.position !== 'fixed' && cs.position !== 'absolute') return false;
    var z = parseInt(cs.zIndex, 10);
    if (!Number.isFinite(z) || z < 999) return false;
    var rect = el.getBoundingClientRect();
    var vw = window.innerWidth || 1;
    var vh = window.innerHeight || 1;
    var coversMost = rect.width >= vw * 0.65 && rect.height >= vh * 0.65;
    if (!coversMost) return false;
    var isTransparent =
      parseFloat(cs.opacity) <= 0.05 ||
      cs.backgroundColor === 'rgba(0, 0, 0, 0)' ||
      cs.backgroundColor === 'transparent';
    var hasNoText = (el.textContent || '').trim().length === 0;
    return isTransparent && hasNoText;
  }

  function sweepOverlays(root) {
    if (!root || !root.querySelectorAll) return;
    var candidates = root.querySelectorAll('div, a, iframe');
    for (var i = 0; i < candidates.length; i++) {
      var node = candidates[i];
      if (node.tagName === 'IFRAME') {
        var src = node.getAttribute('src') || '';
        if (isAdUrl(src)) {
          node.remove();
          recordBlock('scripts');
        }
      } else if (isClickTrapOverlay(node)) {
        node.style.setProperty('pointer-events', 'none', 'important');
        node.style.setProperty('display', 'none', 'important');
        recordBlock('overlays');
      }
    }
  }

  var observer = new MutationObserver(function(mutations) {
    for (var i = 0; i < mutations.length; i++) {
      var added = mutations[i].addedNodes;
      for (var j = 0; j < added.length; j++) {
        var n = added[j];
        if (n.nodeType !== 1) continue;
        if (shouldBlockNode(n)) {
          try { n.remove(); } catch (_) {}
          continue;
        }
        if (isClickTrapOverlay(n)) {
          n.style.setProperty('pointer-events', 'none', 'important');
          n.style.setProperty('display', 'none', 'important');
          recordBlock('overlays');
        }
      }
    }
  });

  if (document.documentElement) {
    observer.observe(document.documentElement, { childList: true, subtree: true });
  }

  window.addEventListener('DOMContentLoaded', function() {
    sweepOverlays(document);
    setTimeout(function() { sweepOverlays(document); }, 1200);
    setTimeout(function() { sweepOverlays(document); }, 3500);
  });

  window.addEventListener('load', function() {
    sweepOverlays(document);
    flushStats();
    emit({
      type: 'PLAYPOOL_PROXY_READY',
      providerOrigin: PROVIDER_ORIGIN
    });
  });
})();
</script>`;
}

export interface SanitizeEmbedResult {
  html: string;
  strippedCount: number;
}

export function sanitizeEmbedHtml(rawHtml: string, effectiveUrl: string): SanitizeEmbedResult {
  const parsed = new URL(effectiveUrl);
  const baseDir = effectiveUrl.slice(0, effectiveUrl.lastIndexOf('/') + 1) || `${parsed.origin}/`;

  let strippedCount = 0;
  let html = rawHtml;

  // 1. Remove meta CSP and meta refresh hijacks
  html = html.replace(/<meta[^>]+http-equiv\s*=\s*["']?(?:content-security-policy|refresh)["']?[^>]*>/gi, () => {
    strippedCount += 1;
    return '';
  });

  // 2. Remove external ad/tracker/anti-devtool <script src="..."> tags
  html = html.replace(
    /<script\b[^>]*\bsrc\s*=\s*["']([^"']+)["'][^>]*>[\s\S]*?<\/script>/gi,
    (match, src: string) => {
      if (isBlockedAdUrl(src)) {
        strippedCount += 1;
        return '<!-- playpool-shield: blocked script -->';
      }
      return match;
    }
  );

  // 3. Remove unmistakable inline ad/popunder/anti-devtool <script> blocks
  html = html.replace(
    /<script\b(?![^>]*\bsrc\s*=)[^>]*>([\s\S]*?)<\/script>/gi,
    (match, body: string) => {
      if (INLINE_AD_SIGNATURES.some((re) => re.test(body))) {
        strippedCount += 1;
        return '<!-- playpool-shield: blocked inline ad script -->';
      }
      return match;
    }
  );

  // 4. Remove ad <iframe> elements
  html = html.replace(
    /<iframe\b[^>]*\bsrc\s*=\s*["']([^"']+)["'][^>]*>[\s\S]*?<\/iframe>/gi,
    (match, src: string) => {
      if (isBlockedAdUrl(src)) {
        strippedCount += 1;
        return '';
      }
      return match;
    }
  );

  // 5. Remove ad prefetch/preconnect links
  html = html.replace(
    /<link\b[^>]*\bhref\s*=\s*["']([^"']+)["'][^>]*>/gi,
    (match, href: string) => {
      if (isBlockedAdUrl(href)) {
        strippedCount += 1;
        return '';
      }
      return match;
    }
  );

  const hasBaseTag = /<base\b/i.test(html);
  const safeBaseHref = baseDir.replace(/"/g, '&quot;');
  const injectedHead = `${hasBaseTag ? '' : `<base href="${safeBaseHref}" />\n`}${buildInjectedShieldScript(
    parsed.origin,
    strippedCount
  )}`;

  if (/<head\b[^>]*>/i.test(html)) {
    html = html.replace(/<head\b[^>]*>/i, (headOpen) => `${headOpen}\n${injectedHead}\n`);
  } else if (/<html\b[^>]*>/i.test(html)) {
    html = html.replace(/<html\b[^>]*>/i, (htmlOpen) => `${htmlOpen}\n<head>\n${injectedHead}\n</head>\n`);
  } else {
    html = `<!doctype html><html><head>${injectedHead}</head><body>${html}</body></html>`;
  }

  return { html, strippedCount };
}

function buildFallbackBridgeHtml(reason: string, targetUrl: string): string {
  const safeReason = JSON.stringify(reason);
  const safeUrl = JSON.stringify(targetUrl);
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <style>
    html, body {
      margin: 0; height: 100%; background: #09090b; color: #f5f5f7;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      display: flex; align-items: center; justify-content: center; text-align: center;
    }
    .box { max-width: 360px; padding: 20px; }
    p { font-size: 13px; color: rgba(235,235,245,0.68); margin: 8px 0 0; }
    strong { font-size: 14px; }
  </style>
</head>
<body>
  <div class="box">
    <strong>Switching to Direct Sandbox…</strong>
    <p>This provider blocked proxy sanitization. Falling back automatically.</p>
  </div>
  <script>
    try {
      if (window.parent && window.parent !== window) {
        window.parent.postMessage({
          type: 'PLAYPOOL_PROXY_FALLBACK',
          reason: ${safeReason},
          url: ${safeUrl}
        }, '*');
      }
    } catch (_) {}
  </script>
</body>
</html>`;
}

function setProxyResponseHeaders(res: Response): void {
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader(
    'Content-Security-Policy',
    [
      "default-src 'self' https: data: blob:",
      "script-src 'self' 'unsafe-inline' 'unsafe-eval' https: blob:",
      "style-src 'self' 'unsafe-inline' https:",
      "img-src 'self' https: data: blob:",
      "media-src 'self' https: blob: data:",
      "connect-src 'self' https: wss: blob:",
      "frame-src https:",
      "frame-ancestors 'self'",
      "object-src 'none'",
    ].join('; ')
  );
}

const PROXY_TOTAL_TIMEOUT_MS = 5500;
const MAX_EMBED_HTML_BYTES = 1_048_576; // 1 MB cap to protect serverless memory

async function readHtmlWithByteLimit(
  response: globalThis.Response,
  maxBytes: number
): Promise<{ html: string; exceeded: boolean }> {
  const declaredLen = Number(response.headers.get('content-length'));
  if (Number.isFinite(declaredLen) && declaredLen > maxBytes) {
    try {
      await response.body?.cancel();
    } catch {
      // ignore
    }
    return { html: '', exceeded: true };
  }

  if (!response.body) {
    const text = await response.text();
    if (Buffer.byteLength(text, 'utf8') > maxBytes) {
      return { html: '', exceeded: true };
    }
    return { html: text, exceeded: false };
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      totalBytes += value.byteLength;
      if (totalBytes > maxBytes) {
        await reader.cancel();
        return { html: '', exceeded: true };
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  return {
    html: Buffer.concat(chunks, totalBytes).toString('utf8'),
    exceeded: false,
  };
}

/**
 * Fetches an allowlisted embed page within a single 5.5s total budget (Vercel Hobby-safe),
 * follows safe redirects (blocking ad/private hosts), caps response size at 1 MB,
 * strips ad scripts/iframes, and injects PlayPool's document_start runtime ad shield.
 */
export async function handleEmbedProxyRequest(req: Request, res: Response): Promise<void> {
  const rawUrl = typeof req.query.url === 'string' ? req.query.url.trim() : '';

  if (!rawUrl || !isAllowedEmbedUrl(rawUrl)) {
    res.status(400).json({ error: 'Only allowlisted HTTPS embed URLs may be proxied.' });
    return;
  }

  let currentUrl = rawUrl;
  let upstreamRes: globalThis.Response | null = null;
  const maxRedirects = 4;

  const controller = new AbortController();
  const deadlineTimer = setTimeout(() => controller.abort(), PROXY_TOTAL_TIMEOUT_MS);

  try {
    for (let step = 0; step <= maxRedirects; step += 1) {
      const parsed = new URL(currentUrl);
      if (parsed.protocol !== 'https:' || isPrivateOrUnsafeHost(parsed.hostname) || isBlockedAdUrl(currentUrl)) {
        setProxyResponseHeaders(res);
        res.status(200).send(buildFallbackBridgeHtml('blocked_redirect', rawUrl));
        return;
      }

      upstreamRes = await fetch(currentUrl, {
        method: 'GET',
        redirect: 'manual',
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
          Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
          'Accept-Language': 'en-US,en;q=0.9',
          Referer: `${parsed.origin}/`,
        },
        signal: controller.signal,
      });

      if (upstreamRes.status >= 300 && upstreamRes.status < 400) {
        const location = upstreamRes.headers.get('location');
        try {
          await upstreamRes.body?.cancel();
        } catch {
          // ignore
        }
        if (!location) break;
        currentUrl = new URL(location, currentUrl).toString();
        continue;
      }

      break;
    }

    if (!upstreamRes) {
      setProxyResponseHeaders(res);
      res.status(200).send(buildFallbackBridgeHtml('upstream_unavailable', rawUrl));
      return;
    }

    const contentType = (upstreamRes.headers.get('content-type') || '').toLowerCase();
    if (!upstreamRes.ok || !contentType.includes('text/html')) {
      try {
        await upstreamRes.body?.cancel();
      } catch {
        // ignore
      }
      setProxyResponseHeaders(res);
      res
        .status(200)
        .send(buildFallbackBridgeHtml(`upstream_status_${upstreamRes.status}`, rawUrl));
      return;
    }

    const { html: rawHtml, exceeded } = await readHtmlWithByteLimit(
      upstreamRes,
      MAX_EMBED_HTML_BYTES
    );
    if (exceeded) {
      setProxyResponseHeaders(res);
      res.status(200).send(buildFallbackBridgeHtml('response_too_large', rawUrl));
      return;
    }

    if (!rawHtml || rawHtml.length < 40 || isCloudflareChallengeHtml(rawHtml)) {
      setProxyResponseHeaders(res);
      res.status(200).send(buildFallbackBridgeHtml('cloudflare_or_challenge', rawUrl));
      return;
    }

    const { html, strippedCount } = sanitizeEmbedHtml(rawHtml, currentUrl);
    setProxyResponseHeaders(res);
    res.setHeader('X-PlayPool-Shield-Stripped', String(strippedCount));
    res.status(200).send(html);
  } catch (err) {
    const isTimeout = err instanceof Error && err.name === 'AbortError';
    console.warn(
      `[api/embed/proxy] Upstream ${isTimeout ? 'timed out (>5.5s)' : 'fetch failed'}, triggering fallback:`,
      err
    );
    setProxyResponseHeaders(res);
    res.status(200).send(buildFallbackBridgeHtml(isTimeout ? 'upstream_timeout' : 'fetch_error', rawUrl));
  } finally {
    clearTimeout(deadlineTimer);
  }
}
