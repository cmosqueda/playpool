// ==UserScript==
// @name         PlayPool Ad & Popup Shield
// @namespace    https://github.com/cmosqueda/playpool
// @version      1.0.0
// @description  Blocks ads, popups, pop-unders, VAST pre-rolls, and invisible click-trap overlays inside PlayPool video embeds on Chrome, Edge, Safari, and Firefox.
// @author       PlayPool
// @run-at       document-start
// @grant        none
// @match        *://vidlink.pro/*
// @match        *://*.vidlink.pro/*
// @match        *://vidfast.pro/*
// @match        *://*.vidfast.pro/*
// @match        *://cinesrc.st/*
// @match        *://*.cinesrc.st/*
// @match        *://www.2embed.cc/*
// @match        *://*.2embed.cc/*
// @match        *://vidsrc.me/*
// @match        *://*.vidsrc.me/*
// @match        *://vidsrc.to/*
// @match        *://*.vidsrc.to/*
// @match        *://vidsrc.sh/*
// @match        *://*.vidsrc.sh/*
// @match        *://*.vidsrc.xyz/*
// @match        *://*.vidsrc.net/*
// @match        *://*.vidsrc.in/*
// @match        *://*.vidsrc.pm/*
// @match        *://*.cloudnestra.com/*
// @match        *://*.2embed.skin/*
// @match        *://*.megacloud.tv/*
// @match        *://*.rabbitstream.net/*
// @match        *://*.vercel.app/*
// @match        *://localhost:*/*
// @match        *://127.0.0.1:*/*
// ==/UserScript==

(function () {
  'use strict';

  var host = window.location.hostname.toLowerCase();
  var isPossiblePlayPoolHost =
    host === 'localhost' || host === '127.0.0.1' || host.endsWith('.vercel.app');

  // If running on PlayPool's own host page, only announce companion presence and exit
  if (isPossiblePlayPoolHost && window.top === window) {
    function isPlayPoolPage() {
      var meta = document.querySelector('meta[name="application-name"]');
      if (meta && meta.getAttribute('content') === 'PlayPool') return true;
      return typeof document.title === 'string' && document.title.indexOf('PlayPool') !== -1;
    }

    function announce() {
      if (!isPlayPoolPage()) return;
      document.documentElement.dataset.playpoolShield = 'userscript';
      document.documentElement.dataset.playpoolShieldVersion = '1.0.0';
      window.postMessage(
        { type: 'PLAYPOOL_COMPANION_HELLO', source: 'userscript', version: '1.0.0' },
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

  // Embed-frame protection
  if (window.__PLAYPOOL_EXT_SHIELD_ACTIVE__) return;
  window.__PLAYPOOL_EXT_SHIELD_ACTIVE__ = true;

  var AD_DOMAINS = [
    'doubleclick.net', 'googlesyndication.com', 'googleadservices.com', 'adservice.google.',
    'popads.net', 'popcash.net', 'propellerads.com', 'propellerclick.com',
    'monetag.com', 'alwingulla.com', 'glizauvo.net', 'dolohen.com', 'upskittyan.com',
    'exoclick.com', 'exosrv.com', 'realsrv.com', 'tsyndicate.com', 'tsyndicate.net',
    'exdynsrv.com', 'magsrv.com', 'juicyads.com', 'trafficjunky.net', 'trafficstars.com',
    'adsterra.com', 'highperformanceformat.com', 'topcreativeformat.com',
    'profitablegate', 'effectivegate', 'acscdn.com', 'hilltopads.net', 'hilltopads.com',
    'onclickperformance.com', 'onclickalgo.com', 'onclickmax.com', 'clickadu.com',
    'admaven.com', 'adcash.com', 'galaksion.com', 'pushame.com', 'pushwoosh.com',
    'taboola.com', 'outbrain.com', 'mgid.com', 'revcontent.com', 'pubmatic.com',
    'openx.net', 'rubiconproject.com', 'criteo.com', 'amazon-adsystem.com',
    'histats.com', 'statcounter.com', 'mc.yandex.ru', 'dtscout.com', 'whos.amung.us',
    'bidgear.com', 'bidvertiser.com', 'adskeeper.com', 'adspyglass.com', 'adsco.re',
    'plugrush.com', 'ero-advertising.com', 'chaturbate.com', 'stripchat.com',
    'bongacams.com', '1xbet', 'melbet', 'betway', 'stake.com', 'a-ads.com',
    'disable-devtool', 'devtools-detector', 'fuckadblock', 'blockadblock', 'cloudflareinsights.com'
  ];

  var AD_PATHS = [
    '/popunder', '/pop.js', '/pops/', '/vast', '/vpaid', '/preroll',
    '/adserver', '/ad_banner', '/banner_ad', '/antiadblock',
    'disable-devtool', 'devtools-detector', 'invoke.js'
  ];

  var pending = { scripts: 0, requests: 0, popups: 0, overlays: 0 };
  var flushTimer = null;

  function emitTelemetry() {
    flushTimer = null;
    if (pending.scripts + pending.requests + pending.popups + pending.overlays <= 0) return;
    var payload = {
      type: 'PLAYPOOL_COMPANION_TELEMETRY',
      source: 'userscript',
      counts: {
        scripts: pending.scripts,
        requests: pending.requests,
        popups: pending.popups,
        overlays: pending.overlays
      }
    };
    pending = { scripts: 0, requests: 0, popups: 0, overlays: 0 };
    try {
      if (window.top && window.top !== window) window.top.postMessage(payload, '*');
    } catch (_) {}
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

  // Inject cosmetic CSS
  var style = document.createElement('style');
  style.textContent =
    '[id*="ad-banner"],[class*="ad-banner"],[id*="popunder"],[class*="popunder"],' +
    '[id*="ad-overlay"],[class*="ad-overlay"],.ad-container,.ads-wrapper,.video-ad-overlay,' +
    'iframe[src*="doubleclick"],iframe[src*="exoclick"],iframe[src*="popads"],' +
    'iframe[src*="adsterra"],iframe[src*="hilltopads"],iframe[src*="monetag"],iframe[src*="chaturbate"]' +
    '{display:none!important;visibility:hidden!important;pointer-events:none!important;width:0!important;height:0!important;}';
  (document.head || document.documentElement).appendChild(style);

  // 1. Lock window.open + alert/confirm/prompt + synthetic _blank clicks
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

  try {
    Object.defineProperty(window, 'open', {
      configurable: false,
      writable: false,
      value: function (url) {
        record('popups');
        return createFakePopupWindow(url);
      }
    });
  } catch (_) {
    window.open = function (url) {
      record('popups');
      return createFakePopupWindow(url);
    };
  }

  window.alert = function () { record('popups'); };
  window.confirm = function () { record('popups'); return false; };
  window.prompt = function () { record('popups'); return null; };

  if (typeof window.Notification !== 'undefined') {
    try {
      window.Notification.requestPermission = function () {
        record('popups');
        return Promise.resolve('denied');
      };
    } catch (_) {}
  }

  var origAnchorClick = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () {
    var href = this.getAttribute('href') || this.href || '';
    var target = (this.getAttribute('target') || '').toLowerCase();
    if (target === '_blank' || isAdUrl(href)) {
      record('popups');
      return;
    }
    return origAnchorClick.apply(this, arguments);
  };

  document.addEventListener(
    'click',
    function (e) {
      var el = e.target;
      while (el && el !== document) {
        if (el.tagName === 'A') {
          var href = el.getAttribute('href') || '';
          var target = (el.getAttribute('target') || '').toLowerCase();
          if (target === '_blank' || isAdUrl(href)) {
            e.preventDefault();
            e.stopImmediatePropagation();
            record('popups');
            return;
          }
        }
        el = el.parentElement;
      }
    },
    true
  );

  // 2. Network interception (fetch, XHR, sendBeacon)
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
      return nativeFetch(input, init);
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

  // 3. Dynamic script/iframe blocker
  var origSetAttr = Element.prototype.setAttribute;
  Element.prototype.setAttribute = function (name, value) {
    if (
      (this.tagName === 'SCRIPT' || this.tagName === 'IFRAME') &&
      String(name).toLowerCase() === 'src' &&
      isAdUrl(String(value || ''))
    ) {
      record('scripts');
      return;
    }
    return origSetAttr.apply(this, arguments);
  };

  function shouldBlockNode(node) {
    if (!node || node.nodeType !== 1) return false;
    if (node.tagName === 'SCRIPT' || node.tagName === 'IFRAME') {
      var src = node.getAttribute('src') || node.src || '';
      if (isAdUrl(src)) {
        record('scripts');
        return true;
      }
    }
    return false;
  }

  var origAppend = Node.prototype.appendChild;
  Node.prototype.appendChild = function (child) {
    if (shouldBlockNode(child)) return child;
    return origAppend.apply(this, arguments);
  };

  var origInsertBefore = Node.prototype.insertBefore;
  Node.prototype.insertBefore = function (child, ref) {
    if (shouldBlockNode(child)) return child;
    return origInsertBefore.apply(this, arguments);
  };

  // 4. Neutralize anti-adblock / anti-devtool detectors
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

  // 5. Invisible click-trap overlay killer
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
    if (rect.width < (window.innerWidth || 1) * 0.65 || rect.height < (window.innerHeight || 1) * 0.65) return false;
    var isTransparent =
      parseFloat(cs.opacity) <= 0.05 ||
      cs.backgroundColor === 'rgba(0, 0, 0, 0)' ||
      cs.backgroundColor === 'transparent';
    return isTransparent && (el.textContent || '').trim().length === 0;
  }

  function sweep(root) {
    if (!root || !root.querySelectorAll) return;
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

  window.addEventListener('DOMContentLoaded', function () {
    sweep(document);
    setTimeout(function () { sweep(document); }, 1000);
    setTimeout(function () { sweep(document); }, 3000);
  });
})();
