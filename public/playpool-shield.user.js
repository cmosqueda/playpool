// ==UserScript==
// @name         PlayPool Ad Shield & Subtitle PiP
// @namespace    https://github.com/cmosqueda/playpool
// @version      2.4.2
// @description  Blocks nested embed ads/redirects/pop-unders, extracts subtitles, detects intros, and powers PlayPool's interactive Subtitle Picture-in-Picture.
// @author       PlayPool
// @run-at       document-start
// @grant        none
// @match        *://*/*
// ==/UserScript==

(function () {
  'use strict';

  var host = (window.location.hostname || '').toLowerCase();
  var isPossiblePlayPoolHost =
    host === 'localhost' || host === '127.0.0.1' || host.endsWith('.vercel.app');

  // Top-level PlayPool page: announce companion v2 presence and exit immediately
  if (window === window.top) {
    if (!isPossiblePlayPoolHost) return;

    function isPlayPoolPage() {
      var meta = document.querySelector('meta[name="application-name"]');
      if (meta && meta.getAttribute('content') === 'PlayPool') return true;
      return typeof document.title === 'string' && document.title.indexOf('PlayPool') !== -1;
    }

    function announce() {
      if (!isPlayPoolPage()) return;
      document.documentElement.dataset.playpoolShield = 'userscript';
      document.documentElement.dataset.playpoolShieldVersion = '2.4.0';
      document.documentElement.dataset.playpoolAdBlocker = 'true';
      document.documentElement.dataset.playpoolPipCapable = 'true';
      window.postMessage(
        {
          type: 'PLAYPOOL_COMPANION_HELLO',
          source: 'userscript',
          version: '2.4.2',
          adBlockerEnabled: true,
          pipEnabled: true,
          capabilities: ['nested-frame-shield', 'subtitle-extractor', 'pip-bridge', 'inframe-sub-sync', 'volume-boost']
        },
        window.location.origin
      );
    }

    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', announce, { once: true });
    } else {
      announce();
    }

    window.addEventListener('message', function (event) {
      if (event.origin !== window.location.origin || !event.data) return;
      if (event.data.type === 'PLAYPOOL_COMPANION_PING') announce();
    });
    return;
  }

  // Inside iframes: strictly activate ONLY when hosted by PlayPool or a known PlayPool embed domain
  var KNOWN_EMBED_HOSTS = [
    'vidlink.pro', 'vidfast.vc', 'vidfast.pro', 'cinesrc.st', '2embed.cc', '2embed.skin',
    'vidsrc.me', 'vidsrc.to', 'vidsrc.sh', 'vidcore.io', 'megaplay.buzz', 'vidsrc.xyz', 'vidsrc.net',
    'vidsrc.in', 'vidsrc.pm', 'cloudnestra.com', 'megacloud.tv', 'rabbitstream.net'
  ];

  function isPlayPoolAncestor() {
    try {
      var origins = window.location.ancestorOrigins;
      if (origins && origins.length > 0) {
        var topOrigin = String(origins[origins.length - 1] || '').toLowerCase();
        if (
          topOrigin.indexOf('localhost') !== -1 ||
          topOrigin.indexOf('127.0.0.1') !== -1 ||
          topOrigin.indexOf('.vercel.app') !== -1
        ) {
          return true;
        }
      }
    } catch (_) {}

    for (var i = 0; i < KNOWN_EMBED_HOSTS.length; i++) {
      if (host === KNOWN_EMBED_HOSTS[i] || host.endsWith('.' + KNOWN_EMBED_HOSTS[i])) return true;
    }
    return false;
  }

  if (!isPlayPoolAncestor()) return;
  if (window.__PLAYPOOL_EXT_SHIELD_V2__) return;
  window.__PLAYPOOL_EXT_SHIELD_V2__ = true;

  var AD_DOMAINS = [
    'doubleclick.net', 'googlesyndication.com', 'googleadservices.com', 'adservice.google.',
    'popads.net', 'popcash.net', 'propellerads.com', 'propellerclick.com',
    'monetag.com', 'alwingulla.com', 'glizauvo.net', 'dolohen.com', 'upskittyan.com',
    'exoclick.com', 'exosrv.com', 'realsrv.com', 'tsyndicate.com', 'tsyndicate.net',
    'exdynsrv.com', 'magsrv.com', 'juicyads.com', 'trafficjunky.net', 'trafficstars.com',
    'adsterra.com', 'highperformanceformat.com', 'topcreativeformat.com',
    'profitablegate', 'effectivegate', 'acscdn.com', 'hilltopads.net', 'hilltopads.com',
    'onclickperformance.com', 'onclickalgo.com', 'onclickmax.com', 'onclkds.com',
    'clickadu.com', 'admaven.com', 'ad-maven.com', 'adcash.com', 'galaksion.com',
    'pushame.com', 'pushwoosh.com', 'notifpush.com', 'pushnest.com', 'richpush.co',
    'evadav.com', 'clickaine.com', 'rtmark.net', 'cdn4ads.com', 'deloplen.com',
    'o333o.com', 'twinqo.com', 'whugiv.com', 'popunderjs.com', 'betteradsystem.com',
    'adexchangeclear.com', 'taboola.com', 'outbrain.com', 'mgid.com', 'revcontent.com',
    'pubmatic.com', 'openx.net', 'rubiconproject.com', 'criteo.com', 'amazon-adsystem.com',
    'histats.com', 'statcounter.com', 'mc.yandex.ru', 'dtscout.com', 'whos.amung.us',
    'bidgear.com', 'bidvertiser.com', 'adskeeper.com', 'adspyglass.com', 'adsco.re',
    'plugrush.com', 'ero-advertising.com', 'chaturbate.com', 'stripchat.com',
    'bongacams.com', '1xbet', 'melbet', 'betway', 'stake.com', 'bc.game', 'roobet.com',
    'a-ads.com', 'disable-devtool', 'devtools-detector', 'fuckadblock', 'blockadblock',
    'cloudflareinsights.com'
  ];

  var AD_PATHS = [
    '/popunder', '/pop.js', '/pops/', '/vast', '/vpaid', '/preroll',
    '/adserver', '/ad_banner', '/banner_ad', '/antiadblock',
    'disable-devtool', 'devtools-detector', 'invoke.js'
  ];

  var pending = { scripts: 0, requests: 0, popups: 0, overlays: 0 };
  var flushTimer = null;

  function postToTop(payload) {
    try {
      if (window.top && window.top !== window) window.top.postMessage(payload, '*');
    } catch (_) {}
  }

  function emitTelemetry() {
    flushTimer = null;
    if (pending.scripts + pending.requests + pending.popups + pending.overlays <= 0) return;
    postToTop({
      type: 'PLAYPOOL_COMPANION_TELEMETRY',
      source: 'userscript',
      counts: {
        scripts: pending.scripts,
        requests: pending.requests,
        popups: pending.popups,
        overlays: pending.overlays
      }
    });
    pending = { scripts: 0, requests: 0, popups: 0, overlays: 0 };
  }

  function record(kind) {
    if (pending[kind] !== undefined) pending[kind] += 1;
    if (!flushTimer) flushTimer = setTimeout(emitTelemetry, 250);
  }

  function isAdUrl(raw) {
    if (!raw || typeof raw !== 'string') return false;
    var s = raw.toLowerCase();
    for (var i = 0; i < AD_DOMAINS.length; i++) if (s.indexOf(AD_DOMAINS[i]) !== -1) return true;
    for (var j = 0; j < AD_PATHS.length; j++) if (s.indexOf(AD_PATHS[j]) !== -1) return true;
    return false;
  }

  function isVastUrl(raw) {
    if (!raw || typeof raw !== 'string') return false;
    var s = raw.toLowerCase();
    return s.indexOf('vast') !== -1 || s.indexOf('vpaid') !== -1 || s.indexOf('preroll') !== -1;
  }

  var style = document.createElement('style');
  style.textContent =
    '[id*="ad-banner"],[class*="ad-banner"],[id*="popunder"],[class*="popunder"],' +
    '[id*="ad-overlay"],[class*="ad-overlay"],.ad-container,.ads-wrapper,.video-ad-overlay,' +
    'iframe[src*="doubleclick"],iframe[src*="exoclick"],iframe[src*="popads"],' +
    'iframe[src*="adsterra"],iframe[src*="hilltopads"],iframe[src*="monetag"],iframe[src*="chaturbate"]' +
    '{display:none!important;visibility:hidden!important;pointer-events:none!important;width:0!important;height:0!important;}' +
    '/* CineSrc: anchor captions to the player height instead of a fixed 180px lift (mid-frame in short players) */' +
    'div[style*="--subtitle-lift"][class*="inset-x-0"]{bottom:clamp(44px,14%,104px)!important;}' +
    'media-controller[userinactive] div[style*="--subtitle-lift"][class*="inset-x-0"]{bottom:clamp(14px,5%,40px)!important;}';
  (document.head || document.documentElement).appendChild(style);

  function createFakePopupWindow(url) {
    return {
      closed: false, opener: null, focus: function () {}, blur: function () {},
      close: function () { this.closed = true; }, postMessage: function () {},
      addEventListener: function () {}, removeEventListener: function () {},
      location: { href: String(url || 'about:blank'), replace: function () {}, assign: function () {} },
      document: { write: function () {}, close: function () {}, open: function () {} }
    };
  }

  function lockWindowOpen(win) {
    if (!win) return;
    try {
      Object.defineProperty(win, 'open', {
        configurable: false, writable: false,
        value: function (url) { record('popups'); return createFakePopupWindow(url); }
      });
    } catch (_) {
      try { win.open = function (url) { record('popups'); return createFakePopupWindow(url); }; } catch (__) {}
    }
  }
  lockWindowOpen(window);

  try {
    var iframeCwDesc = Object.getOwnPropertyDescriptor(HTMLIFrameElement.prototype, 'contentWindow');
    if (iframeCwDesc && iframeCwDesc.get) {
      Object.defineProperty(HTMLIFrameElement.prototype, 'contentWindow', {
        configurable: true,
        get: function () {
          var cw = iframeCwDesc.get.call(this);
          try { if (cw && cw.location && cw.location.href === 'about:blank') lockWindowOpen(cw); } catch (_) {}
          return cw;
        }
      });
    }
  } catch (_) {}

  window.alert = function () { record('popups'); };
  window.confirm = function () { record('popups'); return false; };
  window.prompt = function () { record('popups'); return null; };

  if (typeof window.Notification !== 'undefined') {
    try {
      window.Notification.requestPermission = function () { record('popups'); return Promise.resolve('denied'); };
    } catch (_) {}
  }

  if (typeof HTMLFormElement !== 'undefined') {
    ['submit', 'requestSubmit'].forEach(function (method) {
      var orig = HTMLFormElement.prototype[method];
      if (typeof orig !== 'function') return;
      HTMLFormElement.prototype[method] = function () {
        var target = (this.getAttribute('target') || '').toLowerCase();
        var action = this.getAttribute('action') || '';
        if (target === '_blank' || isAdUrl(action)) { record('popups'); return; }
        return orig.apply(this, arguments);
      };
    });
  }

  var origAnchorClick = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () {
    var href = this.getAttribute('href') || this.href || '';
    var target = (this.getAttribute('target') || '').toLowerCase();
    if (target === '_blank' || isAdUrl(href) || (href && /^https?:\/\//i.test(href) && href.indexOf(window.location.origin) !== 0)) {
      record('popups');
      return;
    }
    return origAnchorClick.apply(this, arguments);
  };

  function guardAnchorEvent(e) {
    var el = e.target;
    while (el && el !== document) {
      if (el.tagName === 'A') {
        var href = el.getAttribute('href') || '';
        var target = (el.getAttribute('target') || '').toLowerCase();
        var isExternal = href && /^https?:\/\//i.test(href) && href.indexOf(window.location.origin) !== 0;
        if (target === '_blank' || isAdUrl(href) || isExternal) {
          e.preventDefault();
          e.stopImmediatePropagation();
          record('popups');
          return;
        }
      }
      el = el.parentElement;
    }
  }
  ['click', 'auxclick', 'pointerdown', 'mousedown'].forEach(function (evtName) {
    document.addEventListener(evtName, guardAnchorEvent, true);
  });

  // Subtitle extraction
  var extractedTracks = [];
  var selectedTrackId = 'auto';
  var activeDomSubtitleText = '';

  function parseTimestampToSeconds(ts) {
    var parts = String(ts || '').trim().replace(',', '.').split(':');
    if (parts.length === 3) return Number(parts[0]) * 3600 + Number(parts[1]) * 60 + Number(parts[2]);
    if (parts.length === 2) return Number(parts[0]) * 60 + Number(parts[1]);
    return NaN;
  }

  function cleanCueText(raw) {
    return String(raw || '')
      .replace(/<[^>]+>/g, '').replace(/\{\\[^}]+\}/g, '')
      .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>').replace(/&#39;/g, "'").replace(/&quot;/g, '"')
      .replace(/\r/g, '').trim();
  }

  // Advanced SubStation Alpha (.ass/.ssa): the format most anime fansubs ship in.
  function parseAssText(body) {
    var lines = String(body).replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').split('\n');
    var inEvents = false, fields = [], cues = [];
    for (var i = 0; i < lines.length; i++) {
      var t = lines[i].trim();
      if (/^\[events\]/i.test(t)) { inEvents = true; continue; }
      if (/^\[.+\]$/.test(t)) { inEvents = false; continue; }
      if (!inEvents) continue;
      if (/^format:/i.test(t)) {
        fields = t.slice(7).split(',').map(function (f) { return f.trim().toLowerCase(); });
        continue;
      }
      if (!/^dialogue:/i.test(t)) continue;
      var si = fields.indexOf('start'), ei = fields.indexOf('end'), ti = fields.indexOf('text');
      if (si < 0 || ei < 0 || ti < 0) continue;
      var parts = t.slice(9).split(',');
      var start = parseTimestampToSeconds(parts[si]);
      var end = parseTimestampToSeconds(parts[ei]);
      var raw = parts.slice(ti).join(',');
      if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) continue;
      if (/\{[^}]*\\p[1-9]/.test(raw)) continue;
      var text = cleanCueText(raw.replace(/\\N/g, '\n').replace(/\\n/g, '\n').replace(/\\h/g, ' '));
      if (text) cues.push({ start: start, end: end, text: text });
    }
    return cues;
  }

  function parseSubtitlesText(body) {
    if (!body || typeof body !== 'string') return [];
    if (/\[events\]/i.test(body.slice(0, 6000)) || /^\s*Dialogue:/m.test(body.slice(0, 30000))) return parseAssText(body);
    var cues = [];
    var blocks = body.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split(/\n{2,}/);
    for (var i = 0; i < blocks.length; i++) {
      var lines = blocks[i].trim().split('\n');
      if (lines.length < 2) continue;
      var idx = -1;
      for (var k = 0; k < Math.min(lines.length, 3); k++) if (lines[k].indexOf('-->') !== -1) { idx = k; break; }
      if (idx === -1) continue;
      var times = lines[idx].split('-->');
      if (times.length < 2) continue;
      var start = parseTimestampToSeconds(times[0].trim().split(' ')[0]);
      var end = parseTimestampToSeconds(times[1].trim().split(' ')[0]);
      if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) continue;
      var text = cleanCueText(lines.slice(idx + 1).join('\n'));
      if (text) cues.push({ start: start, end: end, text: text });
    }
    return cues;
  }

  function guessTrackLabel(url, index) {
    var lower = String(url || '').toLowerCase();
    var map = [
      ['english', 'English'], ['eng', 'English'], ['/en.', 'English'],
      ['spanish', 'Spanish'], ['french', 'French'], ['german', 'German'],
      ['japanese', 'Japanese'], ['korean', 'Korean'], ['portuguese', 'Portuguese'],
      ['arabic', 'Arabic'], ['indonesian', 'Indonesian'], ['filipino', 'Filipino']
    ];
    for (var i = 0; i < map.length; i++) if (lower.indexOf(map[i][0]) !== -1) return map[i][1];
    return 'Subtitle #' + (index + 1);
  }

  function shouldSniffSub(url, ct) {
    var c = String(ct || '').toLowerCase(), u = String(url || '').toLowerCase();
    if (/video\/|audio\/|image\/|font\/|javascript|text\/css|text\/html|mpegurl/.test(c) || /\.(ts|m4s|mp4|webm|m3u8|js|css|png|jpg|jpeg|webp|woff2?|svg)(\?|#|$)/i.test(u)) return false;
    return /text\/vtt|subrip|text\/srt|x-ssa|x-ass|text\/plain/.test(c) || /\.(vtt|srt|ass|ssa)(\?|#|$)|subtitle|caption|wyzie|opensub|\/sub\b/i.test(u);
  }

  function ingestSubtitlePayload(url, text) {
    if (!text || typeof text !== 'string' || text.length < 18 || text.length > 1500000) return;
    var head = text.slice(0, 600).trimStart();
    if (head.indexOf('WEBVTT') !== 0 && !/\[Script Info\]|\[Events\]|^\s*Dialogue:/im.test(head) && !/\d{1,2}:\d{2}(?::\d{2})?[,.]\d{3}\s*-->\s*\d{1,2}:\d{2}(?::\d{2})?[,.]\d{3}/.test(head)) return;
    var cues = parseSubtitlesText(text);
    if (!cues.length) return;
    var trackObj = null;
    for (var i = 0; i < extractedTracks.length; i++) {
      if (extractedTracks[i].url === url) { extractedTracks[i].cues = cues; trackObj = extractedTracks[i]; break; }
    }
    if (!trackObj) {
      trackObj = { id: 'sub-' + (extractedTracks.length + 1), label: guessTrackLabel(url, extractedTracks.length), url: url, cues: cues };
      extractedTracks.push(trackObj);
    }
    postToTop({ type: 'PLAYPOOL_SUBTITLE_TRACK_CAPTURED', track: { id: trackObj.id, label: trackObj.label, cues: trackObj.cues.slice(0, 5000) } });
  }

  function findActiveCueInTrack(track, t) {
    var hits = [];
    for (var i = 0; i < track.cues.length; i++) {
      var c = track.cues[i];
      if (t >= c.start && t <= c.end) hits.push(c.text);
      else if (c.start > t + 1.5) break;
    }
    return hits.join('\n');
  }

  function queryAllDeep(sel, root, out) {
    out = out || []; root = root || document;
    try { var m = root.querySelectorAll(sel); for (var i = 0; i < m.length; i++) out.push(m[i]); } catch (_) {}
    try { var a = root.querySelectorAll('*'); for (var j = 0; j < a.length; j++) if (a[j].shadowRoot) queryAllDeep(sel, a[j].shadowRoot, out); } catch (_) {}
    return out;
  }

  function isVisibleEl(el) {
    if (!el || el.nodeType !== 1) return false;
    var cs = window.getComputedStyle(el);
    if (!cs || cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) <= 0.05) return false;
    var r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  }

  function isNoiseSubText(txt) {
    if (!txt) return true;
    var c = txt.trim();
    if (c.length < 2 || c.length > 260) return true;
    if (/^[−\-+]?\d{1,2}:\d{2}(?::\d{2})?(?:\.\d{1,3})?(?:\s*(?:\/|-|–|—|−|\||of|\n)\s*[−\-+]?\d{1,2}:\d{2}(?::\d{2})?(?:\.\d{1,3})?)*$/i.test(c)) return true;
    if (/^[\d\s:\/.,\-–—−|+()%xX]+$/.test(c)) return true;
    if (/^(1080p|720p|480p|360p|4k|hd|sd|auto|cc|sub|dub|live|play|pause|mute|settings|speed|quality|skip intro)$/i.test(c)) return true;
    return false;
  }

  function isControlEl(el) {
    var cur = el;
    for (var d = 0; d < 4 && cur && cur.nodeType === 1; d++) {
      var s = (typeof cur.className === 'string' ? cur.className : '') + ' ' + (cur.id || '') + ' ' + (cur.getAttribute('role') || '');
      if (/\b(?:time|duration|elapsed|remaining|progress|slider|seek|scrubber|control|controls|toolbar|tooltip|volume|buffering|spinner|loader|speed|quality|menu|settings)\b/i.test(s)) return true;
      cur = cur.parentElement;
    }
    return false;
  }

  function readDomSubtitleText(video) {
    var sel = '.jw-text-track-cue,.jw-captions,.art-subtitle,.plyr__caption,.plyr__captions,.vjs-text-track-cue,.vjs-text-track-display,.shaka-text-container,.vds-captions,.vds-cue,media-captions,[part*="caption"],[part*="cue"],[data-part="captions"],[class*="subtitle"],[class*="caption"],[class*="cue"]';
    var nodes = queryAllDeep(sel, document);
    var best = '';
    for (var i = 0; i < nodes.length; i++) {
      var el = nodes[i];
      if (!isVisibleEl(el) || el.tagName === 'BUTTON' || el.tagName === 'TIME' || isControlEl(el) || (el.querySelector && el.querySelector('button,input,select,video'))) continue;
      var txt = cleanCueText(el.innerText || el.textContent || '');
      if (!isNoiseSubText(txt)) {
        if (!best || txt.length < best.length) best = txt;
      }
    }
    if (best) return best;
    if (video) {
      var vr = video.getBoundingClientRect();
      if (vr.width > 120 && vr.height > 80) {
        var all = document.querySelectorAll('div,span,p');
        for (var k = 0; k < all.length; k++) {
          var c = all[k];
          if (c.childElementCount > 3 || isControlEl(c) || (c.querySelector && c.querySelector('button,input,video,svg'))) continue;
          var cs = window.getComputedStyle(c);
          if (!cs || cs.pointerEvents !== 'none' || cs.display === 'none' || cs.visibility === 'hidden') continue;
          var r = c.getBoundingClientRect();
          if (r.height < 12 || r.top < vr.top + vr.height * 0.52 || r.bottom > vr.bottom - 28) continue;
          var ct = cleanCueText(c.innerText || c.textContent || '');
          if (!isNoiseSubText(ct)) return ct;
        }
      }
    }
    return '';
  }

  function resolveCurrentSubtitle(video) {
    if (selectedTrackId === 'off') return '';
    var t = video ? video.currentTime || 0 : 0;
    if (selectedTrackId.indexOf('tt-') === 0 && video && video.textTracks) {
      var tr = video.textTracks[parseInt(selectedTrackId.slice(3), 10)];
      if (tr) {
        try { if (tr.mode === 'disabled') tr.mode = 'hidden'; } catch (_) {}
        if (tr.activeCues && tr.activeCues.length > 0) return cleanCueText(tr.activeCues[0].text || '');
      }
    }
    if (selectedTrackId !== 'auto') {
      for (var i = 0; i < extractedTracks.length; i++) {
        if (extractedTracks[i].id === selectedTrackId) return findActiveCueInTrack(extractedTracks[i], t);
      }
    }
    var domTxt = readDomSubtitleText(video);
    if (domTxt) return domTxt;
    if (video && video.textTracks) {
      for (var k = 0; k < video.textTracks.length; k++) {
        var tt = video.textTracks[k];
        if (tt && tt.mode !== 'disabled' && tt.activeCues && tt.activeCues.length > 0) {
          var out = [];
          for (var a = 0; a < tt.activeCues.length; a++) {
            var ct = cleanCueText(tt.activeCues[a].text || '');
            if (ct) out.push(ct);
          }
          if (out.length) return out.join('\n');
        }
      }
    }
    if (extractedTracks.length > 0) return findActiveCueInTrack(extractedTracks[0], t);
    return '';
  }

  var capturedHlsUrls = Object.create(null);
  function isLikelyHlsUrl(rawUrl, ct) {
    if (!rawUrl || typeof rawUrl !== 'string' || isAdUrl(rawUrl) || isVastUrl(rawUrl)) return false;
    var u = rawUrl.toLowerCase();
    var c = String(ct || '').toLowerCase();
    if (/\.(ts|m4s|mp4|webm|vtt|srt|js|css|png|jpg|jpeg|webp|woff2?|svg)(\?|#|$)/i.test(u)) return false;
    return c.indexOf('mpegurl') !== -1 || /\.m3u8(\?|#|$)/i.test(u) || /\/master\.m3u8|\/index\.m3u8|\/playlist\.m3u8/i.test(u);
  }
  function reportCapturedHls(rawUrl, bodyText) {
    try {
      var absUrl = new URL(rawUrl, window.location.href).toString();
      if (!/^https?:\/\//i.test(absUrl) || isAdUrl(absUrl)) return;
      var trimmed = typeof bodyText === 'string' ? bodyText.trimStart() : '';
      var hasExtM3u = trimmed.indexOf('#EXTM3U') === 0;
      var isMaster = trimmed.indexOf('#EXT-X-STREAM-INF') !== -1;
      if (!hasExtM3u && !/\.m3u8(\?|#|$)/i.test(absUrl)) return;
      if (capturedHlsUrls[absUrl] && (!isMaster || capturedHlsUrls[absUrl].isMaster)) return;
      capturedHlsUrls[absUrl] = { isMaster: isMaster };
      postToTop({
        type: 'PLAYPOOL_HLS_STREAM_CAPTURED',
        stream: {
          url: absUrl,
          isMaster: isMaster,
          providerOrigin: window.location.origin || '',
          referer: window.location.href || window.location.origin || '',
          label: isMaster ? 'Master Adaptive HLS' : 'Direct HLS Playlist',
          capturedAt: Date.now()
        }
      });
    } catch (_) {}
  }

  if (typeof window.fetch === 'function') {
    var nativeFetch = window.fetch.bind(window);
    window.fetch = function (input, init) {
      var url = typeof input === 'string' ? input : (input && input.url) || '';
      if (isAdUrl(url)) {
        record('requests');
        return Promise.resolve(
          isVastUrl(url)
            ? new Response('<VAST version="3.0"></VAST>', { status: 200, headers: { 'Content-Type': 'application/xml' } })
            : new Response('', { status: 204 })
        );
      }
      var p = nativeFetch(input, init);
      p.then(function (r) {
        if (!r || !r.ok) return;
        var ct = r.headers ? r.headers.get('content-type') : '';
        var finalUrl = r.url || url;
        if (isLikelyHlsUrl(finalUrl, ct)) {
          r.clone().text().then(function (t) { reportCapturedHls(finalUrl, t); }).catch(function () { reportCapturedHls(finalUrl, ''); });
          return;
        }
        if (shouldSniffSub(url, ct)) {
          r.clone().text().then(function (t) { ingestSubtitlePayload(url, t); }).catch(function () {});
        }
      }).catch(function () {});
      return p;
    };
  }

  if (typeof window.XMLHttpRequest === 'function') {
    var origOpen = XMLHttpRequest.prototype.open;
    var origSend = XMLHttpRequest.prototype.send;
    XMLHttpRequest.prototype.open = function (method, url) {
      this.__ppUrl = typeof url === 'string' ? url : String(url || '');
      this.__ppBlocked = isAdUrl(this.__ppUrl);
      if (this.__ppBlocked) { record('requests'); return; }
      return origOpen.apply(this, arguments);
    };
    XMLHttpRequest.prototype.send = function () {
      if (this.__ppBlocked) {
        var self = this;
        setTimeout(function () {
          try {
            Object.defineProperty(self, 'readyState', { value: 4 });
            Object.defineProperty(self, 'status', { value: 200 });
            Object.defineProperty(self, 'responseText', { value: isVastUrl(self.__ppUrl) ? '<VAST version="3.0"></VAST>' : '' });
            if (typeof self.onreadystatechange === 'function') self.onreadystatechange();
            if (typeof self.onload === 'function') self.onload();
          } catch (_) {}
        }, 5);
        return;
      }
      this.addEventListener('load', function () {
        try {
          var ct = this.getResponseHeader ? this.getResponseHeader('content-type') : '';
          var finalUrl = this.responseURL || this.__ppUrl || '';
          if (isLikelyHlsUrl(finalUrl, ct)) {
            reportCapturedHls(finalUrl, (!this.responseType || this.responseType === 'text') ? this.responseText : '');
            return;
          }
          if (this.responseType && this.responseType !== 'text') return;
          if (shouldSniffSub(this.__ppUrl, ct) && typeof this.responseText === 'string') {
            ingestSubtitlePayload(this.__ppUrl, this.responseText);
          }
        } catch (_) {}
      });
      return origSend.apply(this, arguments);
    };
  }

  if (navigator && typeof navigator.sendBeacon === 'function') {
    var origBeacon = navigator.sendBeacon.bind(navigator);
    navigator.sendBeacon = function (url, data) {
      if (isAdUrl(String(url || ''))) { record('requests'); return true; }
      return origBeacon(url, data);
    };
  }

  function guardElementSetAttribute(Ctor) {
    if (!Ctor || !Ctor.prototype || typeof Ctor.prototype.setAttribute !== 'function') return;
    var orig = Ctor.prototype.setAttribute;
    Ctor.prototype.setAttribute = function (name, value) {
      if (typeof name === 'string' && name.toLowerCase() === 'src' && typeof value === 'string' && isAdUrl(value)) {
        record('scripts');
        return;
      }
      try { return orig.apply(this, arguments); } catch (_) { return undefined; }
    };
  }
  function guardElementSrcProperty(Ctor) {
    if (!Ctor || !Ctor.prototype) return;
    try {
      var desc = Object.getOwnPropertyDescriptor(Ctor.prototype, 'src');
      if (!desc || !desc.set || !desc.get) return;
      Object.defineProperty(Ctor.prototype, 'src', {
        configurable: true, enumerable: desc.enumerable,
        get: function () { return desc.get.call(this); },
        set: function (value) {
          if (typeof value === 'string' && isAdUrl(value)) { record('scripts'); return; }
          return desc.set.call(this, value);
        }
      });
    } catch (_) {}
  }
  guardElementSetAttribute(typeof HTMLScriptElement !== 'undefined' ? HTMLScriptElement : null);
  guardElementSetAttribute(typeof HTMLIFrameElement !== 'undefined' ? HTMLIFrameElement : null);
  guardElementSrcProperty(typeof HTMLScriptElement !== 'undefined' ? HTMLScriptElement : null);
  guardElementSrcProperty(typeof HTMLIFrameElement !== 'undefined' ? HTMLIFrameElement : null);

  function shouldBlockNode(node) {
    if (!node || node.nodeType !== 1) return false;
    if (node.tagName === 'SCRIPT' || node.tagName === 'IFRAME') {
      if (isAdUrl(node.getAttribute('src') || node.src || '')) { record('scripts'); return true; }
    }
    return false;
  }

  var noop = function () {};
  var noopObj = { on: noop, check: noop, emitEvent: noop, setOption: noop, clearEvent: noop };
  ['DisableDevtool', 'disableDevtool', 'devtoolsDetector', 'fuckAdBlock', 'blockAdBlock', 'sniffAdBlock'].forEach(function (g) {
    try { Object.defineProperty(window, g, { configurable: true, writable: true, value: g.indexOf('AdBlock') !== -1 ? noopObj : noop }); } catch (_) {}
  });

  function isClickTrapOverlay(el) {
    if (!el || el.nodeType !== 1) return false;
    var tag = el.tagName;
    if (tag !== 'DIV' && tag !== 'A' && tag !== 'SPAN' && tag !== 'SECTION') return false;
    if (el.querySelector && el.querySelector('video, iframe, button, input, [role="slider"]')) return false;
    var cs = window.getComputedStyle(el);
    if (!cs || (cs.position !== 'fixed' && cs.position !== 'absolute')) return false;
    var z = parseInt(cs.zIndex, 10);
    if (!Number.isFinite(z) || z < 999) return false;
    var rect = el.getBoundingClientRect();
    if (rect.width < (window.innerWidth || 1) * 0.65 || rect.height < (window.innerHeight || 1) * 0.65) return false;
    var isTransparent = parseFloat(cs.opacity) <= 0.05 || cs.backgroundColor === 'rgba(0, 0, 0, 0)' || cs.backgroundColor === 'transparent';
    return isTransparent && (el.textContent || '').trim().length === 0;
  }

  var observer = new MutationObserver(function (mutations) {
    for (var i = 0; i < mutations.length; i++) {
      var added = mutations[i].addedNodes;
      for (var j = 0; j < added.length; j++) {
        var n = added[j];
        if (n.nodeType !== 1) continue;
        if (shouldBlockNode(n)) { try { n.remove(); } catch (_) {} continue; }
        if (isClickTrapOverlay(n)) {
          n.style.setProperty('pointer-events', 'none', 'important');
          n.style.setProperty('display', 'none', 'important');
          record('overlays');
        }
      }
    }
  });
  if (document.documentElement) observer.observe(document.documentElement, { childList: true, subtree: true });

  // Media controller + WebRTC PiP loopback
  function findPrimaryVideo() {
    var vids = document.querySelectorAll('video');
    var best = null, bestScore = -1;
    for (var i = 0; i < vids.length; i++) {
      var v = vids[i], r = v.getBoundingClientRect();
      var score = r.width * r.height + (v.readyState > 0 ? 500000 : 0) + (!v.paused ? 1000000 : 0);
      if (score > bestScore) { bestScore = score; best = v; }
    }
    return best;
  }

  var OUTRO_LABEL = /^skip\s*(outro|ed|ending|(?:end(?:ing)?\s+)?credits)$/i;

  function findDomSkipIntroButton(outroOnly) {
    var nodes = document.querySelectorAll('button, [role="button"], a, div[class*="skip"]');
    for (var i = 0; i < nodes.length; i++) {
      var el = nodes[i];
      if (!el.getClientRects().length) continue;
      var style = window.getComputedStyle(el);
      if (style.visibility === 'hidden' || parseFloat(style.opacity) <= 0.05) continue;
      var labels = [el.getAttribute('aria-label'), el.innerText || el.textContent, el.getAttribute('title')];
      var label = labels.map(function (text) { return (text || '').trim(); }).find(function (text) {
        return OUTRO_LABEL.test(text) || (!outroOnly && /^skip\s*(intro|opening|op|recap)$/i.test(text));
      });
      if (label) return { element: el, label: label };
    }
    return null;
  }

  var activePeer = null, activeSessionId = null, pipStreamActive = false, attachedVideoRef = null, lastStateEmitAt = 0, lastEmittedSub = '';
  function teardownPipStream() {
    pipStreamActive = false;
    if (activePeer) { try { activePeer.close(); } catch (_) {} activePeer = null; }
    activeSessionId = null;
  }

  function startPipStreamLoopback(sessionId) {
    teardownPipStream();
    pipStreamActive = true;
    var video = findPrimaryVideo();
    if (!video || typeof RTCPeerConnection === 'undefined') {
      postToTop({ type: 'PLAYPOOL_PIP_STREAM_UNAVAILABLE', sessionId: sessionId });
      return;
    }
    var stream = null;
    try {
      var fn = video.captureStream || video.mozCaptureStream;
      if (typeof fn === 'function') {
        var raw = fn.call(video);
        var vt = raw.getVideoTracks();
        if (vt && vt.length > 0) stream = new MediaStream([vt[0]]);
      }
    } catch (_) {}
    if (!stream) {
      postToTop({ type: 'PLAYPOOL_PIP_STREAM_UNAVAILABLE', sessionId: sessionId });
      return;
    }
    activeSessionId = sessionId;
    var pc = new RTCPeerConnection({ iceServers: [] });
    activePeer = pc;
    stream.getVideoTracks().forEach(function (track) { pc.addTrack(track, stream); });
    pc.onicecandidate = function (ev) {
      if (ev.candidate && activeSessionId === sessionId) {
        postToTop({ type: 'PLAYPOOL_PIP_ICE_FROM_EMBED', sessionId: sessionId, candidate: ev.candidate.toJSON ? ev.candidate.toJSON() : ev.candidate });
      }
    };
    pc.createOffer().then(function (offer) {
      return pc.setLocalDescription(offer).then(function () {
        postToTop({ type: 'PLAYPOOL_PIP_OFFER', sessionId: sessionId, sdp: { type: offer.type, sdp: offer.sdp } });
      });
    }).catch(function () {
      postToTop({ type: 'PLAYPOOL_PIP_STREAM_UNAVAILABLE', sessionId: sessionId });
    });
  }

  // ===== Volume boost: WebAudio gain up to 200% + soft limiter =====
  // Runs inside the embed's own frame, so it can reach the <video> that the parent page cannot.
  // Every video in the frame is hooked (not just the main one), the audio context is unlocked by any
  // click/key inside the frame, and new or swapped players are picked up instantly through media
  // events and a DOM observer. Only media that is safe to route through WebAudio (blob:/MSE or
  // same-origin) is hooked, and only once the context is running, because hooking while suspended
  // or cross-origin would silence the player.
  var boostGain = 1;
  var boostCtx = null;
  var boostGraphs = typeof WeakMap === 'function' ? new WeakMap() : null;
  var boostWatchTimer = null;
  var boostObserver = null;
  var boostObserverTimer = null;
  var boostUnlockBound = false;
  var boostLastReport = '';

  function reportBoost(ok, reason) {
    var key = ok + '|' + (reason || '') + '|' + boostGain;
    if (key === boostLastReport) return;
    boostLastReport = key;
    postToTop({ type: 'PLAYPOOL_VOLUME_BOOST_STATE', ok: ok, gain: boostGain, reason: reason || null });
  }

  function isBoostSafeMedia(video) {
    if (video.srcObject) return true;
    var src = video.currentSrc || video.src || '';
    if (!src) return false;
    if (src.indexOf('blob:') === 0) return true;
    try { return new URL(src, location.href).origin === location.origin; } catch (_) { return false; }
  }

  function relayBoostToChildFrames() {
    var frames = document.querySelectorAll('iframe');
    for (var i = 0; i < frames.length; i++) {
      try {
        frames[i].contentWindow.postMessage(
          { type: 'PLAYPOOL_PLAYER_CMD', action: 'setVolumeBoost', gain: boostGain },
          '*'
        );
      } catch (_) {}
    }
  }

  // Exactly linear up to 0.7 full-scale, then a smooth tanh knee: boosted peaks are rounded off
  // instead of hard-clipping, and the gain percentage stays accurate (no compressor makeup gain).
  function makeSoftClipCurve() {
    var n = 2048, curve = new Float32Array(n), t = 0.7;
    for (var i = 0; i < n; i++) {
      var x = (i / (n - 1)) * 2 - 1, a = Math.abs(x);
      var y = a <= t ? a : t + (1 - t) * Math.tanh((a - t) / (1 - t));
      curve[i] = x < 0 ? -y : y;
    }
    return curve;
  }

  function listBoostVideos() {
    var light = document.getElementsByTagName('video');
    if (light && light.length > 0) return Array.prototype.slice.call(light);
    try {
      return typeof queryAllDeep === 'function' ? Array.prototype.slice.call(queryAllDeep('video', document)) : [];
    } catch (_) { return []; }
  }

  function hasUnhookedVideo() {
    if (!boostGraphs) return false;
    var vids = listBoostVideos();
    for (var i = 0; i < vids.length; i++) if (!boostGraphs.get(vids[i])) return true;
    return false;
  }

  function ensureBoostCtx() {
    if (boostCtx) return boostCtx;
    var Ctor = window.AudioContext || window.webkitAudioContext;
    if (!Ctor) return null;
    try {
      boostCtx = new Ctor();
      boostCtx.onstatechange = function () {
        if (boostCtx && boostCtx.state === 'running' && boostGain > 1.001) applyVolumeBoost();
      };
    } catch (_) { boostCtx = null; }
    return boostCtx;
  }

  function applyVolumeBoost() {
    if (!boostGraphs) { reportBoost(false, 'unsupported'); return; }
    var videos = listBoostVideos();
    if (videos.length === 0) {
      relayBoostToChildFrames();
      return;
    }

    var hooked = 0, unsafe = 0, waiting = false;
    for (var i = 0; i < videos.length; i++) {
      var video = videos[i];
      var graph = boostGraphs.get(video);

      if (!graph) {
        if (boostGain <= 1.001) continue;
        if (!isBoostSafeMedia(video)) { unsafe++; continue; }
        var ctx = ensureBoostCtx();
        if (!ctx) { reportBoost(false, 'unsupported'); return; }
        if (ctx.state !== 'running') {
          try { ctx.resume(); } catch (_) {}
          waiting = true;
          continue;
        }
        try {
          var source = ctx.createMediaElementSource(video);
          var gainNode = ctx.createGain();
          var limiter = ctx.createWaveShaper();
          limiter.curve = makeSoftClipCurve();
          limiter.oversample = '2x';
          source.connect(gainNode);
          gainNode.connect(limiter);
          limiter.connect(ctx.destination);
          graph = { gain: gainNode };
          boostGraphs.set(video, graph);
        } catch (_) { unsafe++; continue; }
      }

      if (graph && boostCtx) {
        graph.gain.gain.setTargetAtTime(boostGain, boostCtx.currentTime, 0.03);
        hooked++;
      }
    }

    if (waiting) {
      bindBoostUnlock();
      setTimeout(function () {
        if (boostCtx && boostCtx.state === 'running') applyVolumeBoost();
        else reportBoost(false, 'blocked');
      }, 900);
      return;
    }
    if (hooked > 0) reportBoost(boostGain > 1.001, null);
    else if (unsafe > 0 && boostGain > 1.001) reportBoost(false, 'unsupported');
  }

  // Browsers keep audio contexts suspended until the user interacts with this frame: any click or
  // key press inside the player unlocks it and applies the pending boost automatically.
  function bindBoostUnlock() {
    if (boostUnlockBound) return;
    boostUnlockBound = true;
    var unlock = function () {
      if (boostGain <= 1.001) return;
      if (boostCtx && boostCtx.state !== 'running') {
        try {
          var p = boostCtx.resume();
          if (p && typeof p.then === 'function') p.then(applyVolumeBoost, function () {});
        } catch (_) {}
      }
      applyVolumeBoost();
    };
    ['pointerdown', 'keydown', 'touchend', 'click'].forEach(function (t) {
      window.addEventListener(t, unlock, true);
    });
    document.addEventListener('visibilitychange', function () {
      if (!document.hidden) unlock();
    });
  }

  // Players swap <video> elements between episodes/servers: hook any new one while boosting.
  function startBoostWatch() {
    bindBoostUnlock();
    if (boostWatchTimer) return;

    boostWatchTimer = setInterval(function () {
      if (boostGain > 1.001 && hasUnhookedVideo()) applyVolumeBoost();
    }, 2500);

    ['play', 'playing', 'loadedmetadata'].forEach(function (t) {
      document.addEventListener(
        t,
        function (e) {
          if (boostGain > 1.001 && e.target && e.target.tagName === 'VIDEO') applyVolumeBoost();
        },
        true
      );
    });

    if (typeof MutationObserver === 'function' && document.documentElement) {
      boostObserver = new MutationObserver(function () {
        if (boostObserverTimer || boostGain <= 1.001) return;
        boostObserverTimer = setTimeout(function () {
          boostObserverTimer = null;
          if (hasUnhookedVideo()) applyVolumeBoost();
        }, 300);
      });
      try { boostObserver.observe(document.documentElement, { childList: true, subtree: true }); } catch (_) {}
    }
  }

  window.addEventListener('message', function (event) {
    if (!event.data || typeof event.data !== 'object') return;
    var msg = event.data;
    if (msg.type === 'PLAYPOOL_PIP_REQUEST_STREAM' && msg.sessionId) { startPipStreamLoopback(msg.sessionId); return; }
    if (msg.type === 'PLAYPOOL_PIP_ANSWER' && activePeer && msg.sessionId === activeSessionId && msg.sdp) {
      activePeer.setRemoteDescription(new RTCSessionDescription(msg.sdp)).catch(function () {}); return;
    }
    if (msg.type === 'PLAYPOOL_PIP_ICE_FROM_TOP' && activePeer && msg.sessionId === activeSessionId && msg.candidate) {
      activePeer.addIceCandidate(new RTCIceCandidate(msg.candidate)).catch(function () {}); return;
    }
    if (msg.type === 'PLAYPOOL_PIP_CLOSE') { teardownPipStream(); return; }
    if (msg.type === 'PLAYPOOL_PLAYER_CMD') {
      var video = findPrimaryVideo();
      if (msg.action === 'selectSubtitleTrack') { selectedTrackId = typeof msg.trackId === 'string' ? msg.trackId : 'auto'; return; }
      if (msg.action === 'setVolumeBoost' && typeof msg.gain === 'number' && Number.isFinite(msg.gain)) {
        boostGain = Math.max(1, Math.min(2, msg.gain));
        applyVolumeBoost();
        startBoostWatch();
        return;
      }
      if (!video) return;
      if (msg.action === 'togglePlay') { video.paused ? video.play().catch(function () {}) : video.pause(); }
      else if (msg.action === 'toggleMute') { video.muted = !video.muted; }
      else if (msg.action === 'seek' && typeof msg.time === 'number') { video.currentTime = Math.max(0, Math.min(video.duration || msg.time, msg.time)); }
      else if (msg.action === 'seekDelta' && typeof msg.delta === 'number') { video.currentTime = Math.max(0, Math.min(video.duration || Infinity, (video.currentTime || 0) + msg.delta)); }
      else if (msg.action === 'setSpeed' && typeof msg.rate === 'number') { video.playbackRate = msg.rate; }
      else if (msg.action === 'setSubtitleOffset' && typeof msg.offset === 'number' && Number.isFinite(msg.offset)) {
        var off = Math.max(-30, Math.min(30, msg.offset));
        if (video.textTracks) {
          for (var ti = 0; ti < video.textTracks.length; ti++) {
            var trk = video.textTracks[ti];
            if (!trk || !trk.cues) continue;
            for (var ci = 0; ci < trk.cues.length; ci++) {
              var cue = trk.cues[ci];
              if (!cue) continue;
              if (typeof cue.__ppOrigStart !== 'number') { cue.__ppOrigStart = cue.startTime; cue.__ppOrigEnd = cue.endTime; }
              try { cue.startTime = Math.max(0, cue.__ppOrigStart - off); cue.endTime = Math.max(cue.startTime + 0.05, cue.__ppOrigEnd - off); } catch (_) {}
            }
          }
        }
        emitUserscriptState(video);
      }
      else if (msg.action === 'skipIntro') {
        var domSkip = findDomSkipIntroButton();
        if (domSkip && domSkip.element) { try { domSkip.element.click(); return; } catch (_) {} }
        video.currentTime = typeof msg.targetTime === 'number' ? Math.max(0, msg.targetTime) : (video.currentTime || 0) + 85;
      }
    }
  });

  document.addEventListener('ended', function (event) {
    var video = event.target;
    if (!(video instanceof HTMLVideoElement) || !video.ended || video !== findPrimaryVideo()) return;
    if (!Number.isFinite(video.duration) || video.duration < 60) return;
    postToTop({
      type: 'PLAYPOOL_MEDIA_ENDED',
      currentTime: video.currentTime,
      duration: video.duration
    });
  }, true);

  function emitUserscriptState(video) {
    if (!video) return;
    lastStateEmitAt = Date.now();
    var subtitleText = pipStreamActive ? resolveCurrentSubtitle(video) : readVideoTextTrackSubtitle(video);
    activeDomSubtitleText = subtitleText;
    var domSkip = video.seeking ? null : findDomSkipIntroButton(!pipStreamActive);
    var tList = extractedTracks.map(function (t) { return { id: t.id, label: t.label, cueCount: t.cues.length }; });
    if (video.textTracks) {
      for (var i = 0; i < video.textTracks.length; i++) {
        var tt = video.textTracks[i];
        if (tt && (tt.kind === 'subtitles' || tt.kind === 'captions' || tt.kind === '')) {
          tList.push({ id: 'tt-' + i, label: tt.label || tt.language || ('Track ' + (i + 1)), cueCount: tt.cues ? tt.cues.length : 0 });
        }
      }
    }
    postToTop({
      type: 'PLAYPOOL_MEDIA_STATE',
      currentTime: Number.isFinite(video.currentTime) ? video.currentTime : 0,
      duration: Number.isFinite(video.duration) ? video.duration : 0,
      paused: Boolean(video.paused),
      muted: Boolean(video.muted),
      playbackRate: Number.isFinite(video.playbackRate) ? video.playbackRate : 1,
      subtitleText: subtitleText,
      tracks: tList,
      activeTrackId: selectedTrackId,
      domSkipIntro: domSkip ? { active: true, label: domSkip.label } : null
    });
  }

  setInterval(function () {
    var video = findPrimaryVideo();
    if (!video) {
      if (!pipStreamActive) return;
      var pSub = readDomSubtitleText(null);
      if (pSub !== activeDomSubtitleText) {
        activeDomSubtitleText = pSub;
        postToTop({ type: 'PLAYPOOL_LIVE_SUBTITLE_TEXT', text: pSub });
      }
      return;
    }
    if (attachedVideoRef !== video) {
      attachedVideoRef = video;
      var bindCue = function () {
        if (!video.textTracks) return;
        for (var j = 0; j < video.textTracks.length; j++) {
          var tr = video.textTracks[j];
          if (!tr || tr.__ppBound) continue;
          tr.__ppBound = true;
          tr.addEventListener('cuechange', function () {
            var s = readVideoTextTrackSubtitle(video);
            if (s !== lastEmittedSub) {
              lastEmittedSub = s;
              postToTop({ type: 'PLAYPOOL_LIVE_SUBTITLE_TEXT', text: s });
            }
            emitUserscriptState(video);
          });
        }
      };
      bindCue();
      if (video.textTracks && video.textTracks.addEventListener) {
        video.textTracks.addEventListener('addtrack', bindCue);
      }
      video.addEventListener('seeked', function () { emitUserscriptState(video); });
      video.addEventListener('play', function () { emitUserscriptState(video); });
      video.addEventListener('pause', function () { emitUserscriptState(video); });
    }
    if (pipStreamActive || Date.now() - lastStateEmitAt >= 650) {
      emitUserscriptState(video);
    }
  }, 250);
})();
