/* PlayPool Shield MV3 — MAIN-world document_start embed protector */
(function () {
  'use strict';
  if (window.__PLAYPOOL_EXT_SHIELD_ACTIVE__) return;
  window.__PLAYPOOL_EXT_SHIELD_ACTIVE__ = true;

  var AD_DOMAINS = [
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
    'cloudflareinsights.com'
  ];

  var AD_PATHS = [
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
    'invoke.js'
  ];

  var pending = { scripts: 0, requests: 0, popups: 0, overlays: 0 };
  var flushTimer = null;

  function emitTelemetry() {
    flushTimer = null;
    var sum = pending.scripts + pending.requests + pending.popups + pending.overlays;
    if (sum <= 0) return;
    var payload = {
      type: 'PLAYPOOL_COMPANION_TELEMETRY',
      source: 'extension',
      counts: {
        scripts: pending.scripts,
        requests: pending.requests,
        popups: pending.popups,
        overlays: pending.overlays
      }
    };
    pending = { scripts: 0, requests: 0, popups: 0, overlays: 0 };
    try {
      if (window.top && window.top !== window) {
        window.top.postMessage(payload, '*');
      }
    } catch (_) {}
  }

  function record(kind) {
    if (pending[kind] !== undefined) pending[kind] += 1;
    if (!flushTimer) flushTimer = setTimeout(emitTelemetry, 250);
  }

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

  // 1. Popup / Pop-under / Scareware Lock (returns anti-detection fake window)
  function createFakePopupWindow(url) {
    return {
      closed: false,
      opener: null,
      focus: function () {},
      blur: function () {},
      close: function () {
        this.closed = true;
      },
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

  // 2. Network-Level Interception (fetch, XHR, sendBeacon)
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

  // 3. Dynamic Ad Script / Iframe Blocker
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

  // 4. Anti-Adblock & Anti-Devtool Neutralization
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

  // 5. Invisible Full-Screen Click-Trap Overlay Killer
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
    if (rect.width < vw * 0.65 || rect.height < vh * 0.65) return false;
    var isTransparent =
      parseFloat(cs.opacity) <= 0.05 ||
      cs.backgroundColor === 'rgba(0, 0, 0, 0)' ||
      cs.backgroundColor === 'transparent';
    var hasNoText = (el.textContent || '').trim().length === 0;
    return isTransparent && hasNoText;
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
