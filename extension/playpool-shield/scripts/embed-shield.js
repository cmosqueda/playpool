/* PlayPool Shield MV3 v2.1 — MAIN-world document_start embed shield, deep subtitle extractor & PiP bridge
 * Strictly scoped: ONLY activates inside iframes hosted by PlayPool (or known embed origins).
 * Supports live adBlockerEnabled & pipEnabled flags from the Chrome extension popup.
 */
(function () {
  'use strict';

  if (window === window.top) return;

  var KNOWN_EMBED_HOSTS = [
    'vidlink.pro',
    'vidfast.pro',
    'cinesrc.st',
    '2embed.cc',
    '2embed.skin',
    'vidsrc.me',
    'vidsrc.to',
    'vidsrc.sh',
    'vidsrc.xyz',
    'vidsrc.net',
    'vidsrc.in',
    'vidsrc.pm',
    'cloudnestra.com',
    'megacloud.tv',
    'rabbitstream.net'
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

    var h = (window.location.hostname || '').toLowerCase();
    for (var i = 0; i < KNOWN_EMBED_HOSTS.length; i++) {
      if (h === KNOWN_EMBED_HOSTS[i] || h.endsWith('.' + KNOWN_EMBED_HOSTS[i])) {
        return true;
      }
    }
    return false;
  }

  if (!isPlayPoolAncestor()) return;
  if (window.__PLAYPOOL_EXT_SHIELD_V2__) return;
  window.__PLAYPOOL_EXT_SHIELD_V2__ = true;

  var flags = {
    adBlockerEnabled: true,
    pipEnabled: true
  };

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
      if (window.top && window.top !== window) {
        window.top.postMessage(payload, '*');
      }
    } catch (_) {}
  }

  function emitTelemetry() {
    flushTimer = null;
    if (pending.scripts + pending.requests + pending.popups + pending.overlays <= 0) return;
    postToTop({
      type: 'PLAYPOOL_COMPANION_TELEMETRY',
      source: 'extension',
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
    if (!flags.adBlockerEnabled || !raw || typeof raw !== 'string') return false;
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

  // =========================================================================
  // 1. POPUP, FORM, BLANK-IFRAME & POINTERDOWN REDIRECT BLOCKER
  // =========================================================================
  function createFakePopupWindow(url) {
    return {
      closed: false,
      opener: null,
      focus: function () {},
      blur: function () {},
      close: function () { this.closed = true; },
      postMessage: function () {},
      addEventListener: function () {},
      removeEventListener: function () {},
      location: { href: String(url || 'about:blank'), replace: function () {}, assign: function () {} },
      document: { write: function () {}, close: function () {}, open: function () {} }
    };
  }

  var nativeWindowOpen = typeof window.open === 'function' ? window.open.bind(window) : null;

  function lockWindowOpen(win) {
    if (!win) return;
    var origOpen = win === window ? nativeWindowOpen : (typeof win.open === 'function' ? win.open.bind(win) : null);
    try {
      Object.defineProperty(win, 'open', {
        configurable: false,
        writable: false,
        value: function (url, target, features) {
          if (!flags.adBlockerEnabled && origOpen) {
            return origOpen(url, target, features);
          }
          record('popups');
          return createFakePopupWindow(url);
        }
      });
    } catch (_) {
      try {
        win.open = function (url, target, features) {
          if (!flags.adBlockerEnabled && origOpen) {
            return origOpen(url, target, features);
          }
          record('popups');
          return createFakePopupWindow(url);
        };
      } catch (__) {}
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
          try {
            if (flags.adBlockerEnabled && cw && cw.location && cw.location.href === 'about:blank') {
              lockWindowOpen(cw);
            }
          } catch (_) {}
          return cw;
        }
      });
    }
  } catch (_) {}

  var nativeAlert = window.alert ? window.alert.bind(window) : null;
  var nativeConfirm = window.confirm ? window.confirm.bind(window) : null;
  var nativePrompt = window.prompt ? window.prompt.bind(window) : null;

  window.alert = function () {
    if (!flags.adBlockerEnabled && nativeAlert) return nativeAlert.apply(window, arguments);
    record('popups');
  };
  window.confirm = function () {
    if (!flags.adBlockerEnabled && nativeConfirm) return nativeConfirm.apply(window, arguments);
    record('popups');
    return false;
  };
  window.prompt = function () {
    if (!flags.adBlockerEnabled && nativePrompt) return nativePrompt.apply(window, arguments);
    record('popups');
    return null;
  };

  if (typeof window.Notification !== 'undefined') {
    try {
      window.Notification.requestPermission = function () {
        record('popups');
        return Promise.resolve('denied');
      };
    } catch (_) {}
  }

  if (typeof HTMLFormElement !== 'undefined') {
    ['submit', 'requestSubmit'].forEach(function (method) {
      var orig = HTMLFormElement.prototype[method];
      if (typeof orig !== 'function') return;
      HTMLFormElement.prototype[method] = function () {
        if (flags.adBlockerEnabled) {
          var target = (this.getAttribute('target') || '').toLowerCase();
          var action = this.getAttribute('action') || '';
          if (target === '_blank' || isAdUrl(action)) {
            record('popups');
            return;
          }
        }
        return orig.apply(this, arguments);
      };
    });
  }

  var origAnchorClick = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () {
    if (flags.adBlockerEnabled) {
      var href = this.getAttribute('href') || this.href || '';
      var target = (this.getAttribute('target') || '').toLowerCase();
      if (
        target === '_blank' ||
        isAdUrl(href) ||
        (href && /^https?:\/\//i.test(href) && href.indexOf(window.location.origin) !== 0)
      ) {
        record('popups');
        return;
      }
    }
    return origAnchorClick.apply(this, arguments);
  };

  function guardAnchorEvent(e) {
    if (!flags.adBlockerEnabled) return;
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

  // =========================================================================
  // 2. DEEP MULTI-SOURCE SUBTITLE EXTRACTOR
  //    (Proxied .vtt/.srt sniffing + video.textTracks + Shadow DOM + Spatial)
  // =========================================================================
  var extractedTracks = []; // [{ id, label, url, cues: [{ start, end, text }] }]
  var selectedTrackId = 'auto'; // 'auto' | 'off' | 'sub-N' | 'tt-N'
  var activeDomSubtitleText = '';

  function parseTimestampToSeconds(ts) {
    var clean = String(ts || '').trim().replace(',', '.');
    var parts = clean.split(':');
    if (parts.length === 3) {
      return Number(parts[0]) * 3600 + Number(parts[1]) * 60 + Number(parts[2]);
    }
    if (parts.length === 2) {
      return Number(parts[0]) * 60 + Number(parts[1]);
    }
    return NaN;
  }

  function cleanCueText(raw) {
    return String(raw || '')
      .replace(/<[^>]+>/g, '')
      .replace(/\{\\[^}]+\}/g, '')
      .replace(/&nbsp;/g, ' ')
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&#39;/g, "'")
      .replace(/&quot;/g, '"')
      .replace(/\r/g, '')
      .trim();
  }

  function parseSubtitlesText(body) {
    if (!body || typeof body !== 'string') return [];
    var cues = [];
    var blocks = body.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split(/\n{2,}/);
    for (var i = 0; i < blocks.length; i++) {
      var lines = blocks[i].trim().split('\n');
      if (lines.length < 2) continue;
      var timeLineIdx = -1;
      for (var k = 0; k < Math.min(lines.length, 3); k++) {
        if (lines[k].indexOf('-->') !== -1) {
          timeLineIdx = k;
          break;
        }
      }
      if (timeLineIdx === -1) continue;
      var times = lines[timeLineIdx].split('-->');
      if (times.length < 2) continue;
      var start = parseTimestampToSeconds(times[0].trim().split(' ')[0]);
      var end = parseTimestampToSeconds(times[1].trim().split(' ')[0]);
      if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) continue;
      var text = cleanCueText(lines.slice(timeLineIdx + 1).join('\n'));
      if (text) cues.push({ start: start, end: end, text: text });
    }
    return cues;
  }

  function guessTrackLabel(url, index) {
    var lower = String(url || '').toLowerCase();
    var map = [
      ['english', 'English'], ['eng', 'English'], ['/en.', 'English'], ['_en', 'English'], ['-en', 'English'], ['lang=en', 'English'],
      ['spanish', 'Spanish'], ['spa', 'Spanish'], ['/es.', 'Spanish'], ['lang=es', 'Spanish'],
      ['french', 'French'], ['fre', 'French'], ['/fr.', 'French'], ['lang=fr', 'French'],
      ['german', 'German'], ['ger', 'German'], ['/de.', 'German'], ['lang=de', 'German'],
      ['japanese', 'Japanese'], ['jpn', 'Japanese'], ['/ja.', 'Japanese'], ['lang=ja', 'Japanese'],
      ['korean', 'Korean'], ['kor', 'Korean'], ['/ko.', 'Korean'], ['lang=ko', 'Korean'],
      ['portuguese', 'Portuguese'], ['por', 'Portuguese'], ['/pt.', 'Portuguese'], ['lang=pt', 'Portuguese'],
      ['arabic', 'Arabic'], ['ara', 'Arabic'], ['/ar.', 'Arabic'], ['lang=ar', 'Arabic'],
      ['indonesian', 'Indonesian'], ['ind', 'Indonesian'], ['lang=id', 'Indonesian'],
      ['tagalog', 'Filipino'], ['filipino', 'Filipino'], ['fil', 'Filipino']
    ];
    for (var i = 0; i < map.length; i++) {
      if (lower.indexOf(map[i][0]) !== -1) return map[i][1];
    }
    try {
      var u = new URL(url, window.location.href);
      var fname = decodeURIComponent(u.pathname.split('/').pop() || '').replace(/\.(vtt|srt)$/i, '');
      if (fname && fname.length >= 2 && fname.length <= 24 && !/^[a-f0-9-]{16,}$/i.test(fname)) {
        return fname;
      }
    } catch (_) {}
    return 'Subtitle #' + (index + 1);
  }

  function shouldSniffResponseForSubtitles(url, contentType) {
    if (!flags.pipEnabled) return false;
    var ct = String(contentType || '').toLowerCase();
    var u = String(url || '').toLowerCase();

    // Never sniff heavy media segments, images, fonts, JS, CSS, HTML, or HLS playlists
    if (
      ct.indexOf('video/') !== -1 ||
      ct.indexOf('audio/') !== -1 ||
      ct.indexOf('image/') !== -1 ||
      ct.indexOf('font/') !== -1 ||
      ct.indexOf('javascript') !== -1 ||
      ct.indexOf('text/css') !== -1 ||
      ct.indexOf('text/html') !== -1 ||
      ct.indexOf('mpegurl') !== -1 ||
      /\.(ts|m4s|mp4|webm|m3u8|js|css|png|jpg|jpeg|webp|woff2?|svg)(\?|#|$)/i.test(u)
    ) {
      return false;
    }

    if (
      ct.indexOf('text/vtt') !== -1 ||
      ct.indexOf('subrip') !== -1 ||
      ct.indexOf('text/srt') !== -1 ||
      ct.indexOf('text/plain') !== -1 ||
      /\.(vtt|srt)(\?|#|$)/i.test(u) ||
      /subtitle|caption|wyzie|opensub|\/sub\b|\/subs\b|sub=|vtt|srt/i.test(u)
    ) {
      return true;
    }
    return false;
  }

  function looksLikeSubtitleBody(text) {
    if (!text || typeof text !== 'string' || text.length < 18 || text.length > 1500000) return false;
    var head = text.slice(0, 600).trimStart();
    if (head.indexOf('WEBVTT') === 0) return true;
    if (/\d{1,2}:\d{2}:\d{2}[,.]\d{3}\s*-->\s*\d{1,2}:\d{2}:\d{2}[,.]\d{3}/.test(head)) return true;
    if (/\d{2}:\d{2}[,.]\d{3}\s*-->\s*\d{2}:\d{2}[,.]\d{3}/.test(head)) return true;
    return false;
  }

  function ingestSubtitlePayload(url, text, forcedLabel) {
    if (!looksLikeSubtitleBody(text)) return;
    var cues = parseSubtitlesText(text);
    if (cues.length === 0) return;

    var trackObj = null;
    for (var i = 0; i < extractedTracks.length; i++) {
      if (extractedTracks[i].url === url) {
        extractedTracks[i].cues = cues;
        if (forcedLabel) extractedTracks[i].label = forcedLabel;
        trackObj = extractedTracks[i];
        break;
      }
    }

    if (!trackObj) {
      trackObj = {
        id: 'sub-' + (extractedTracks.length + 1),
        label: forcedLabel || guessTrackLabel(url, extractedTracks.length),
        url: url,
        cues: cues
      };
      extractedTracks.push(trackObj);
    }

    // Relay full parsed cues to PlayPool top window so cross-frame PiP ALWAYS has subtitles!
    postToTop({
      type: 'PLAYPOOL_SUBTITLE_TRACK_CAPTURED',
      track: {
        id: trackObj.id,
        label: trackObj.label,
        cues: trackObj.cues.slice(0, 5000)
      }
    });
  }

  function findActiveCueInTrack(track, currentTime) {
    if (!track || !track.cues || !track.cues.length) return '';
    var hits = [];
    for (var i = 0; i < track.cues.length; i++) {
      var c = track.cues[i];
      if (currentTime >= c.start && currentTime <= c.end) {
        hits.push(c.text);
      } else if (c.start > currentTime + 1.5) {
        break;
      }
    }
    return hits.join('\n');
  }

  function readSingleVideoTextTrack(track, currentTime) {
    if (!track) return '';
    try {
      if (track.activeCues && track.activeCues.length > 0) {
        var activeTexts = [];
        for (var a = 0; a < track.activeCues.length; a++) {
          var cueText = cleanCueText(track.activeCues[a].text || '');
          if (cueText) activeTexts.push(cueText);
        }
        if (activeTexts.length > 0) return activeTexts.join('\n');
      }
      if (track.cues && track.cues.length > 0) {
        var manualTexts = [];
        for (var c = 0; c < track.cues.length; c++) {
          var cue = track.cues[c];
          if (currentTime >= cue.startTime && currentTime <= cue.endTime) {
            var txt = cleanCueText(cue.text || '');
            if (txt) manualTexts.push(txt);
          }
        }
        if (manualTexts.length > 0) return manualTexts.join('\n');
      }
    } catch (_) {}
    return '';
  }

  function readVideoTextTrackSubtitle(video, specificIndex) {
    if (!video || !video.textTracks || video.textTracks.length === 0) return '';
    var t = video.currentTime || 0;

    if (typeof specificIndex === 'number') {
      var chosen = video.textTracks[specificIndex];
      if (chosen) {
        try {
          if (chosen.mode === 'disabled') chosen.mode = 'hidden';
        } catch (_) {}
        return readSingleVideoTextTrack(chosen, t);
      }
      return '';
    }

    // Prefer tracks currently in 'showing' or 'hidden' mode first
    for (var i = 0; i < video.textTracks.length; i++) {
      var tr = video.textTracks[i];
      if (!tr || (tr.kind !== 'subtitles' && tr.kind !== 'captions' && tr.kind !== '')) continue;
      if (tr.mode === 'disabled') continue;
      var txt = readSingleVideoTextTrack(tr, t);
      if (txt) return txt;
    }
    return '';
  }

  function isElementVisible(el) {
    if (!el || el.nodeType !== 1) return false;
    var cs = window.getComputedStyle(el);
    if (!cs) return false;
    if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) <= 0.05) {
      return false;
    }
    var rect = el.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  }

  // Deep query that pierces Shadow DOM (Vidstack, Web Component players)
  function queryAllDeep(selector, root, results) {
    results = results || [];
    root = root || document;
    try {
      var matched = root.querySelectorAll(selector);
      for (var i = 0; i < matched.length; i++) results.push(matched[i]);
    } catch (_) {}

    try {
      var all = root.querySelectorAll('*');
      for (var j = 0; j < all.length; j++) {
        if (all[j].shadowRoot) {
          queryAllDeep(selector, all[j].shadowRoot, results);
        }
      }
    } catch (_) {}
    return results;
  }

  function isUiNoiseText(txt) {
    if (!txt) return true;
    var clean = txt.trim();
    if (clean.length < 2 || clean.length > 260) return true;
    // Reject timestamps, durations, elapsed/total time pairs (e.g. "04:12", "04:12 / 24:05", "04:12\n24:05", "-12:05", "00:01:23 - 01:30:00")
    if (/^[−\-+]?\d{1,2}:\d{2}(?::\d{2})?(?:\.\d{1,3})?(?:\s*(?:\/|-|–|—|−|\||of|\n)\s*[−\-+]?\d{1,2}:\d{2}(?::\d{2})?(?:\.\d{1,3})?)*$/i.test(clean)) {
      return true;
    }
    // Reject strings containing ONLY digits, colons, punctuation, spaces, %, or playback speed markers
    if (/^[\d\s:\/.,\-–—−|+()%xX]+$/.test(clean)) {
      return true;
    }
    if (/^(1080p|720p|480p|360p|240p|4k|uhd|fhd|hd|sd|auto|cc|sub|dub|live|play|pause|mute|unmute|fullscreen|settings|speed|quality|audio|subtitles|captions|skip intro|skip opening|skip outro|next episode|loading\.{0,3}|buffering\.{0,3})$/i.test(clean)) {
      return true;
    }
    return false;
  }

  function isPlayerControlNode(el) {
    if (!el || el.nodeType !== 1) return false;
    var cur = el;
    for (var depth = 0; depth < 4 && cur && cur.nodeType === 1; depth++) {
      var cls = (typeof cur.className === 'string' ? cur.className : '') + ' ' + (cur.id || '') + ' ' + (cur.getAttribute('role') || '');
      if (/\b(?:time|duration|elapsed|remaining|progress|slider|seek|scrubber|control|controls|toolbar|tooltip|volume|buffering|spinner|loader|speed|quality|menu|settings)\b/i.test(cls)) {
        return true;
      }
      cur = cur.parentElement;
    }
    return false;
  }

  function readDomSubtitleText(video) {
    var selector = [
      '.jw-text-track-cue',
      '.jw-captions',
      '.art-subtitle',
      '.plyr__caption',
      '.plyr__captions',
      '.vjs-text-track-cue',
      '.vjs-text-track-display',
      '.shaka-text-container',
      '.vds-captions',
      '.vds-cue',
      'media-captions',
      '[part*="caption"]',
      '[part*="cue"]',
      '[data-part="captions"]',
      '[data-part="cue"]',
      '[class*="subtitle"]',
      '[class*="caption"]',
      '[class*="cue"]'
    ].join(',');

    var nodes = queryAllDeep(selector, document);
    var bestText = '';
    for (var i = 0; i < nodes.length; i++) {
      var el = nodes[i];
      if (!isElementVisible(el)) continue;
      if (el.tagName === 'BUTTON' || el.tagName === 'SELECT' || el.tagName === 'OPTION' || el.tagName === 'TIME') continue;
      if (isPlayerControlNode(el)) continue;
      if (el.querySelector && el.querySelector('button, input, select, video')) continue;
      var text = cleanCueText(el.innerText || el.textContent || '');
      if (!isUiNoiseText(text)) {
        if (!bestText || text.length < bestText.length) {
          bestText = text;
        }
      }
    }
    if (bestText) return bestText;

    // Spatial fallback for Tailwind/CSS-module players with obfuscated class names:
    if (video) {
      var vRect = video.getBoundingClientRect();
      if (vRect.width > 120 && vRect.height > 80) {
        var bottomTop = vRect.top + vRect.height * 0.52;
        var bottomEnd = vRect.bottom - 28; // stay above the bottom seekbar/time control strip
        var centerX = vRect.left + vRect.width / 2;
        var allEls = document.querySelectorAll('div, span, p');
        for (var k = 0; k < allEls.length; k++) {
          var cand = allEls[k];
          if (cand.childElementCount > 3) continue;
          if (isPlayerControlNode(cand)) continue;
          if (cand.querySelector && cand.querySelector('button, input, select, video, svg')) continue;
          var cs = window.getComputedStyle(cand);
          if (!cs || cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) <= 0.1) continue;
          if (cs.pointerEvents !== 'none') continue;
          var r = cand.getBoundingClientRect();
          if (r.height < 12 || r.height > vRect.height * 0.35 || r.width < 12) continue;
          if (r.top < bottomTop || r.bottom > bottomEnd) continue;
          var elCenterX = r.left + r.width / 2;
          if (Math.abs(elCenterX - centerX) > vRect.width * 0.25) continue;
          var candTxt = cleanCueText(cand.innerText || cand.textContent || '');
          if (!isUiNoiseText(candTxt)) {
            return candTxt;
          }
        }
      }
    }

    return '';
  }

  function resolveCurrentSubtitle(video) {
    if (selectedTrackId === 'off') return '';
    var t = video ? video.currentTime || 0 : 0;

    if (selectedTrackId.indexOf('tt-') === 0) {
      var ttIdx = parseInt(selectedTrackId.slice(3), 10);
      if (Number.isFinite(ttIdx)) {
        return readVideoTextTrackSubtitle(video, ttIdx);
      }
    }

    if (selectedTrackId !== 'auto') {
      for (var i = 0; i < extractedTracks.length; i++) {
        if (extractedTracks[i].id === selectedTrackId) {
          return findActiveCueInTrack(extractedTracks[i], t);
        }
      }
    }

    // Auto priority: 1) Live DOM/Shadow DOM caption, 2) video.textTracks, 3) captured .vtt/.srt
    var domTxt = readDomSubtitleText(video);
    if (domTxt) return domTxt;

    var ttTxt = readVideoTextTrackSubtitle(video);
    if (ttTxt) return ttTxt;

    if (extractedTracks.length > 0) {
      var chosen = extractedTracks[0];
      for (var k = 0; k < extractedTracks.length; k++) {
        if (extractedTracks[k].label.toLowerCase().indexOf('english') !== -1) {
          chosen = extractedTracks[k];
          break;
        }
      }
      return findActiveCueInTrack(chosen, t);
    }

    return '';
  }

  // =========================================================================
  // 3. NETWORK INTERCEPTION (Ad Blocking + Universal Subtitle Capture)
  // =========================================================================
  if (typeof window.fetch === 'function') {
    var nativeFetch = window.fetch.bind(window);
    window.fetch = function (input, init) {
      var url = typeof input === 'string' ? input : (input && input.url) || '';
      if (isAdUrl(url)) {
        record('requests');
        if (isVastUrl(url)) {
          return Promise.resolve(
            new Response('<VAST version="3.0"></VAST>', {
              status: 200,
              headers: { 'Content-Type': 'application/xml' }
            })
          );
        }
        return Promise.resolve(new Response('', { status: 204 }));
      }

      var promise = nativeFetch(input, init);
      promise
        .then(function (res) {
          if (!res || !res.ok) return;
          var ct = res.headers ? res.headers.get('content-type') || '' : '';
          if (!shouldSniffResponseForSubtitles(url, ct)) return;
          res
            .clone()
            .text()
            .then(function (txt) {
              ingestSubtitlePayload(url, txt);
            })
            .catch(function () {});
        })
        .catch(function () {});
      return promise;
    };
  }

  if (typeof window.XMLHttpRequest === 'function') {
    var origOpen = XMLHttpRequest.prototype.open;
    var origSend = XMLHttpRequest.prototype.send;
    XMLHttpRequest.prototype.open = function (method, url) {
      this.__ppUrl = typeof url === 'string' ? url : String(url || '');
      this.__ppBlocked = isAdUrl(this.__ppUrl);
      if (this.__ppBlocked) {
        record('requests');
        return;
      }
      return origOpen.apply(this, arguments);
    };
    XMLHttpRequest.prototype.send = function () {
      if (this.__ppBlocked) {
        var self = this;
        setTimeout(function () {
          try {
            Object.defineProperty(self, 'readyState', { value: 4 });
            Object.defineProperty(self, 'status', { value: 200 });
            Object.defineProperty(self, 'responseText', {
              value: isVastUrl(self.__ppUrl) ? '<VAST version="3.0"></VAST>' : ''
            });
            if (typeof self.onreadystatechange === 'function') self.onreadystatechange();
            if (typeof self.onload === 'function') self.onload();
          } catch (_) {}
        }, 5);
        return;
      }

      this.addEventListener('load', function () {
        try {
          if (this.responseType && this.responseType !== 'text') return;
          var ct = this.getResponseHeader ? this.getResponseHeader('content-type') || '' : '';
          if (!shouldSniffResponseForSubtitles(this.__ppUrl, ct)) return;
          if (typeof this.responseText === 'string') {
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
      if (isAdUrl(String(url || ''))) {
        record('requests');
        return true;
      }
      return origBeacon(url, data);
    };
  }

  // =========================================================================
  // 4. TARGETED AD SCRIPT/IFRAME BLOCKER, ANTI-ADBLOCK & CLICK-TRAP KILLER
  // =========================================================================
  function guardElementSetAttribute(Ctor) {
    if (!Ctor || !Ctor.prototype || typeof Ctor.prototype.setAttribute !== 'function') return;
    var orig = Ctor.prototype.setAttribute;
    Ctor.prototype.setAttribute = function (name, value) {
      if (typeof name === 'string' && name.toLowerCase() === 'src' && typeof value === 'string' && isAdUrl(value)) {
        record('scripts');
        return;
      }
      try {
        return orig.apply(this, arguments);
      } catch (_) {
        return undefined;
      }
    };
  }

  function guardElementSrcProperty(Ctor) {
    if (!Ctor || !Ctor.prototype) return;
    try {
      var desc = Object.getOwnPropertyDescriptor(Ctor.prototype, 'src');
      if (!desc || !desc.set || !desc.get) return;
      Object.defineProperty(Ctor.prototype, 'src', {
        configurable: true,
        enumerable: desc.enumerable,
        get: function () {
          return desc.get.call(this);
        },
        set: function (value) {
          if (typeof value === 'string' && isAdUrl(value)) {
            record('scripts');
            return;
          }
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
    if (!flags.adBlockerEnabled || !node || node.nodeType !== 1) return false;
    if (node.tagName === 'SCRIPT' || node.tagName === 'IFRAME') {
      var src = node.getAttribute('src') || node.src || '';
      if (isAdUrl(src)) {
        record('scripts');
        return true;
      }
    }
    return false;
  }

  var noop = function () {};
  var noopObj = { on: noop, check: noop, emitEvent: noop, setOption: noop, clearEvent: noop };
  ['DisableDevtool', 'disableDevtool', 'devtoolsDetector', 'fuckAdBlock', 'blockAdBlock', 'sniffAdBlock'].forEach(
    function (g) {
      try {
        Object.defineProperty(window, g, {
          configurable: true,
          writable: true,
          value: g.indexOf('AdBlock') !== -1 ? noopObj : noop
        });
      } catch (_) {}
    }
  );

  function isClickTrapOverlay(el) {
    if (!flags.adBlockerEnabled || !el || el.nodeType !== 1) return false;
    var tag = el.tagName;
    if (tag !== 'DIV' && tag !== 'A' && tag !== 'SPAN' && tag !== 'SECTION') return false;
    if (el.querySelector && el.querySelector('video, iframe, button, input, [role="slider"]')) return false;
    var cs = window.getComputedStyle(el);
    if (!cs) return false;
    if (cs.position !== 'fixed' && cs.position !== 'absolute') return false;
    var z = parseInt(cs.zIndex, 10);
    if (!Number.isFinite(z) || z < 999) return false;
    var rect = el.getBoundingClientRect();
    if (rect.width < (window.innerWidth || 1) * 0.65 || rect.height < (window.innerHeight || 1) * 0.65) return false;
    var isTransparent =
      parseFloat(cs.opacity) <= 0.05 ||
      cs.backgroundColor === 'rgba(0, 0, 0, 0)' ||
      cs.backgroundColor === 'transparent';
    return isTransparent && (el.textContent || '').trim().length === 0;
  }

  function sweep(root) {
    if (!flags.adBlockerEnabled || !root || !root.querySelectorAll) return;
    var nodes = root.querySelectorAll('div, a, iframe');
    for (var i = 0; i < nodes.length; i++) {
      var n = nodes[i];
      if (n.tagName === 'IFRAME') {
        if (isAdUrl(n.getAttribute('src') || '')) {
          n.remove();
          record('scripts');
        }
      } else if (isClickTrapOverlay(n)) {
        n.style.setProperty('pointer-events', 'none', 'important');
        n.style.setProperty('display', 'none', 'important');
        record('overlays');
      }
    }
  }

  var observer = new MutationObserver(function (mutations) {
    if (!flags.adBlockerEnabled) return;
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
          record('overlays');
        }
      }
    }
  });

  if (document.documentElement) {
    observer.observe(document.documentElement, { childList: true, subtree: true });
  }

  // =========================================================================
  // 5. MEDIA CONTROLLER, INTRO DETECTOR & LOCAL WEBRTC LOOPBACK FOR DOC-PIP
  // =========================================================================
  function findPrimaryVideo() {
    var vids = queryAllDeep('video', document);
    if (!vids || vids.length === 0) return null;
    var best = null;
    var bestScore = -1;
    for (var i = 0; i < vids.length; i++) {
      var v = vids[i];
      var rect = v.getBoundingClientRect();
      var area = rect.width * rect.height;
      var score = area + (v.readyState > 0 ? 500000 : 0) + (!v.paused ? 1000000 : 0);
      if (score > bestScore) {
        bestScore = score;
        best = v;
      }
    }
    return best;
  }

  function findDomSkipIntroButton() {
    var candidates = queryAllDeep('button, [role="button"], a, div[class*="skip"]', document);
    for (var i = 0; i < candidates.length; i++) {
      var el = candidates[i];
      if (!isElementVisible(el)) continue;
      var txt = (el.innerText || el.textContent || '').trim();
      if (!txt || txt.length > 26) continue;
      if (/^skip\s*(intro|opening|op|recap|outro|ed)$/i.test(txt)) {
        return { element: el, label: txt };
      }
    }
    return null;
  }

  var fetchedTrackSrcs = Object.create(null);
  function scanTrackElements(video) {
    if (!video) return;
    var tracks = video.querySelectorAll('track[src]');
    for (var i = 0; i < tracks.length; i++) {
      var src = tracks[i].getAttribute('src') || '';
      if (!src || fetchedTrackSrcs[src]) continue;
      fetchedTrackSrcs[src] = true;
      (function (trackSrc, trackLabel) {
        try {
          window
            .fetch(trackSrc)
            .then(function (r) { return r.ok ? r.text() : ''; })
            .then(function (txt) {
              if (!txt) return;
              ingestSubtitlePayload(trackSrc, txt, trackLabel || undefined);
            })
            .catch(function () {});
        } catch (_) {}
      })(src, tracks[i].getAttribute('label') || '');
    }
  }

  var activePeer = null;
  var activeSessionId = null;
  var activeCanvasLoop = null;

  function teardownPipStream() {
    if (activeCanvasLoop) {
      activeCanvasLoop.stop = true;
      activeCanvasLoop = null;
    }
    if (activePeer) {
      try { activePeer.close(); } catch (_) {}
      activePeer = null;
    }
    activeSessionId = null;
  }

  function captureVideoOnlyStream(video) {
    try {
      var fn = video.captureStream || video.mozCaptureStream;
      if (typeof fn === 'function') {
        var rawStream = fn.call(video);
        var vTracks = rawStream.getVideoTracks();
        if (vTracks && vTracks.length > 0) {
          return new MediaStream([vTracks[0]]);
        }
      }
    } catch (_) {}

    try {
      var canvas = document.createElement('canvas');
      canvas.width = Math.min(video.videoWidth || 640, 960);
      canvas.height = Math.min(video.videoHeight || 360, 540);
      var ctx = canvas.getContext('2d');
      if (!ctx) return null;
      var loopState = { stop: false };
      activeCanvasLoop = loopState;
      function drawFrame() {
        if (loopState.stop) return;
        try {
          if (video.readyState >= 2) {
            ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
          }
        } catch (_) {
          loopState.stop = true;
          return;
        }
        if (typeof video.requestVideoFrameCallback === 'function') {
          video.requestVideoFrameCallback(drawFrame);
        } else {
          requestAnimationFrame(drawFrame);
        }
      }
      drawFrame();
      return canvas.captureStream(30);
    } catch (_) {
      return null;
    }
  }

  function startPipStreamLoopback(sessionId) {
    teardownPipStream();
    if (!flags.pipEnabled) {
      postToTop({ type: 'PLAYPOOL_PIP_STREAM_UNAVAILABLE', sessionId: sessionId });
      return;
    }
    var video = findPrimaryVideo();
    if (!video || typeof RTCPeerConnection === 'undefined') {
      postToTop({ type: 'PLAYPOOL_PIP_STREAM_UNAVAILABLE', sessionId: sessionId });
      return;
    }

    var stream = captureVideoOnlyStream(video);
    if (!stream || stream.getVideoTracks().length === 0) {
      postToTop({ type: 'PLAYPOOL_PIP_STREAM_UNAVAILABLE', sessionId: sessionId });
      return;
    }

    activeSessionId = sessionId;
    var pc = new RTCPeerConnection({ iceServers: [] });
    activePeer = pc;

    stream.getVideoTracks().forEach(function (track) {
      pc.addTrack(track, stream);
    });

    pc.onicecandidate = function (ev) {
      if (ev.candidate && activeSessionId === sessionId) {
        postToTop({
          type: 'PLAYPOOL_PIP_ICE_FROM_EMBED',
          sessionId: sessionId,
          candidate: ev.candidate.toJSON ? ev.candidate.toJSON() : ev.candidate
        });
      }
    };

    pc.createOffer()
      .then(function (offer) {
        return pc.setLocalDescription(offer).then(function () {
          postToTop({
            type: 'PLAYPOOL_PIP_OFFER',
            sessionId: sessionId,
            sdp: { type: offer.type, sdp: offer.sdp }
          });
        });
      })
      .catch(function () {
        postToTop({ type: 'PLAYPOOL_PIP_STREAM_UNAVAILABLE', sessionId: sessionId });
      });
  }

  window.addEventListener('message', function (event) {
    if (!event.data || typeof event.data !== 'object') return;
    var msg = event.data;

    if (msg.type === 'PLAYPOOL_SYNC_FLAGS') {
      if (typeof msg.adBlockerEnabled === 'boolean') flags.adBlockerEnabled = msg.adBlockerEnabled;
      if (typeof msg.pipEnabled === 'boolean') {
        flags.pipEnabled = msg.pipEnabled;
        if (!flags.pipEnabled) teardownPipStream();
      }
      return;
    }

    if (msg.type === 'PLAYPOOL_PIP_REQUEST_STREAM' && msg.sessionId) {
      startPipStreamLoopback(msg.sessionId);
      return;
    }

    if (msg.type === 'PLAYPOOL_PIP_ANSWER' && activePeer && msg.sessionId === activeSessionId && msg.sdp) {
      activePeer.setRemoteDescription(new RTCSessionDescription(msg.sdp)).catch(function () {});
      return;
    }

    if (msg.type === 'PLAYPOOL_PIP_ICE_FROM_TOP' && activePeer && msg.sessionId === activeSessionId && msg.candidate) {
      activePeer.addIceCandidate(new RTCIceCandidate(msg.candidate)).catch(function () {});
      return;
    }

    if (msg.type === 'PLAYPOOL_PIP_CLOSE') {
      teardownPipStream();
      return;
    }

    if (msg.type === 'PLAYPOOL_PLAYER_CMD') {
      var video = findPrimaryVideo();
      var action = msg.action;

      if (action === 'selectSubtitleTrack') {
        selectedTrackId = typeof msg.trackId === 'string' ? msg.trackId : 'auto';
        if (video && selectedTrackId.indexOf('tt-') === 0) {
          var idx = parseInt(selectedTrackId.slice(3), 10);
          if (video.textTracks && video.textTracks[idx] && video.textTracks[idx].mode === 'disabled') {
            try { video.textTracks[idx].mode = 'hidden'; } catch (_) {}
          }
        }
        return;
      }

      if (!video) return;

      if (action === 'togglePlay') {
        if (video.paused) video.play().catch(function () {});
        else video.pause();
      } else if (action === 'play') {
        video.play().catch(function () {});
      } else if (action === 'pause') {
        video.pause();
      } else if (action === 'toggleMute') {
        video.muted = !video.muted;
      } else if (action === 'seek' && typeof msg.time === 'number' && Number.isFinite(msg.time)) {
        var dur = Number.isFinite(video.duration) ? video.duration : msg.time;
        video.currentTime = Math.max(0, Math.min(dur, msg.time));
      } else if (action === 'seekDelta' && typeof msg.delta === 'number' && Number.isFinite(msg.delta)) {
        var maxDur = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : Infinity;
        video.currentTime = Math.max(0, Math.min(maxDur, (video.currentTime || 0) + msg.delta));
      } else if (action === 'setSpeed' && typeof msg.rate === 'number' && msg.rate >= 0.25 && msg.rate <= 4) {
        video.playbackRate = msg.rate;
      } else if (action === 'skipIntro') {
        var domSkip = findDomSkipIntroButton();
        if (domSkip && domSkip.element) {
          try {
            domSkip.element.click();
            return;
          } catch (_) {}
        }
        if (typeof msg.targetTime === 'number' && Number.isFinite(msg.targetTime)) {
          video.currentTime = Math.max(0, msg.targetTime);
        } else {
          video.currentTime = (video.currentTime || 0) + 85;
        }
      }
    }
  });

  // Broadcast live media, subtitles & intro state every 200ms
  setInterval(function () {
    if (!flags.pipEnabled) return;
    var video = findPrimaryVideo();

    if (!video) {
      // Even if video lives in a nested child iframe, relay any DOM captions rendered in this frame!
      var parentDomSub = readDomSubtitleText(null);
      if (parentDomSub !== activeDomSubtitleText) {
        activeDomSubtitleText = parentDomSub;
        postToTop({ type: 'PLAYPOOL_LIVE_SUBTITLE_TEXT', text: parentDomSub });
      }
      return;
    }

    scanTrackElements(video);
    var subtitleText = resolveCurrentSubtitle(video);
    activeDomSubtitleText = subtitleText;
    var domSkip = findDomSkipIntroButton();

    // Combine extracted .vtt/.srt tracks + native video.textTracks
    var trackList = extractedTracks.map(function (t) {
      return { id: t.id, label: t.label, cueCount: t.cues.length };
    });

    if (video.textTracks && video.textTracks.length > 0) {
      for (var i = 0; i < video.textTracks.length; i++) {
        var tt = video.textTracks[i];
        if (!tt || (tt.kind !== 'subtitles' && tt.kind !== 'captions' && tt.kind !== '')) continue;
        trackList.push({
          id: 'tt-' + i,
          label: tt.label || tt.language || ('Track ' + (i + 1)),
          cueCount: tt.cues ? tt.cues.length : 0
        });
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
      tracks: trackList,
      activeTrackId: selectedTrackId,
      domSkipIntro: domSkip ? { active: true, label: domSkip.label } : null
    });
  }, 200);

  window.addEventListener('DOMContentLoaded', function () {
    sweep(document);
    setTimeout(function () { sweep(document); }, 1000);
    setTimeout(function () { sweep(document); }, 3000);
  });
})();
