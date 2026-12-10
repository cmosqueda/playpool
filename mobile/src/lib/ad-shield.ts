/**
 * Ad shield for provider pages, injected into every frame before the page's own scripts run.
 * A port of the web app's companion shield (public/playpool-shield.user.js), minus subtitle/PiP features:
 * it blocks known ad hosts (fetch, XHR, beacons, script/iframe sources), pop-ups, alert/confirm spam,
 * ad-block detectors, external-link clicks, and the transparent full-screen "click trap" layers that
 * make a player feel untouchable.
 *
 * Written as plain ES5 in a string: it must not contain backticks or "${".
 */
const AD_DOMAINS = [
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
  'cloudflareinsights.com',
];

const AD_PATHS = [
  '/popunder', '/pop.js', '/pops/', '/vast', '/vpaid', '/preroll',
  '/adserver', '/ad_banner', '/banner_ad', '/antiadblock',
  'disable-devtool', 'devtools-detector', 'invoke.js',
];

export const AD_SHIELD_SCRIPT = `(function(){
  if (window.__PP_MOBILE_SHIELD__) return; window.__PP_MOBILE_SHIELD__ = true;
  var AD_DOMAINS = ${JSON.stringify(AD_DOMAINS)};
  var AD_PATHS = ${JSON.stringify(AD_PATHS)};
  var count = 0, timer = null;
  function record(){
    count++;
    if (timer) return;
    timer = setTimeout(function(){
      timer = null;
      try { window.ReactNativeWebView.postMessage(JSON.stringify({ kind: 'shield', blocked: count })); } catch (e) {}
      count = 0;
    }, 400);
  }
  function isAdUrl(raw){
    if (!raw || typeof raw !== 'string') return false;
    var s = raw.toLowerCase(), i;
    for (i = 0; i < AD_DOMAINS.length; i++) if (s.indexOf(AD_DOMAINS[i]) !== -1) return true;
    for (i = 0; i < AD_PATHS.length; i++) if (s.indexOf(AD_PATHS[i]) !== -1) return true;
    return false;
  }
  function isVast(raw){ var s = String(raw || '').toLowerCase(); return s.indexOf('vast') !== -1 || s.indexOf('vpaid') !== -1 || s.indexOf('preroll') !== -1; }

  try {
    var st = document.createElement('style');
    st.textContent = '[id*="ad-banner"],[class*="ad-banner"],[id*="popunder"],[class*="popunder"],[id*="ad-overlay"],[class*="ad-overlay"],.ad-container,.ads-wrapper,.video-ad-overlay,iframe[src*="doubleclick"],iframe[src*="exoclick"],iframe[src*="popads"],iframe[src*="adsterra"],iframe[src*="hilltopads"],iframe[src*="monetag"]{display:none!important;visibility:hidden!important;pointer-events:none!important;width:0!important;height:0!important;}';
    (document.head || document.documentElement).appendChild(st);
  } catch (e) {}

  function fakeWindow(url){
    return { closed: false, opener: null, focus: function(){}, blur: function(){}, close: function(){ this.closed = true; }, postMessage: function(){},
      addEventListener: function(){}, removeEventListener: function(){},
      location: { href: String(url || 'about:blank'), replace: function(){}, assign: function(){} },
      document: { write: function(){}, close: function(){}, open: function(){} } };
  }
  function lockOpen(win){
    if (!win) return;
    try { Object.defineProperty(win, 'open', { configurable: false, writable: false, value: function(u){ record(); return fakeWindow(u); } }); }
    catch (e) { try { win.open = function(u){ record(); return fakeWindow(u); }; } catch (e2) {} }
  }
  lockOpen(window);
  try {
    var d = Object.getOwnPropertyDescriptor(HTMLIFrameElement.prototype, 'contentWindow');
    if (d && d.get) Object.defineProperty(HTMLIFrameElement.prototype, 'contentWindow', { configurable: true, get: function(){
      var cw = d.get.call(this);
      try { if (cw && cw.location && cw.location.href === 'about:blank') lockOpen(cw); } catch (e) {}
      return cw;
    } });
  } catch (e) {}

  window.alert = function(){ record(); };
  window.confirm = function(){ record(); return false; };
  window.prompt = function(){ record(); return null; };
  try { if (window.Notification) window.Notification.requestPermission = function(){ record(); return Promise.resolve('denied'); }; } catch (e) {}

  ['submit', 'requestSubmit'].forEach(function(m){
    var o = HTMLFormElement.prototype[m]; if (typeof o !== 'function') return;
    HTMLFormElement.prototype[m] = function(){
      var t = (this.getAttribute('target') || '').toLowerCase();
      if (t === '_blank' || isAdUrl(this.getAttribute('action') || '')) { record(); return; }
      return o.apply(this, arguments);
    };
  });
  var oc = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function(){
    var href = this.getAttribute('href') || this.href || '', t = (this.getAttribute('target') || '').toLowerCase();
    if (t === '_blank' || isAdUrl(href) || (href && /^https?:\\/\\//i.test(href) && href.indexOf(location.origin) !== 0)) { record(); return; }
    return oc.apply(this, arguments);
  };
  function guard(e){
    var el = e.target;
    while (el && el !== document) {
      if (el.tagName === 'A') {
        var href = el.getAttribute('href') || '', t = (el.getAttribute('target') || '').toLowerCase();
        var ext = href && /^https?:\\/\\//i.test(href) && href.indexOf(location.origin) !== 0;
        if (t === '_blank' || isAdUrl(href) || ext) { e.preventDefault(); e.stopImmediatePropagation(); record(); return; }
      }
      el = el.parentElement;
    }
  }
  ['click', 'auxclick', 'pointerdown', 'mousedown'].forEach(function(n){ document.addEventListener(n, guard, true); });

  if (typeof window.fetch === 'function') {
    var nf = window.fetch.bind(window);
    window.fetch = function(input, init){
      var url = typeof input === 'string' ? input : (input && input.url) || '';
      if (isAdUrl(url)) { record(); return Promise.resolve(isVast(url) ? new Response('<VAST version="3.0"></VAST>', { status: 200, headers: { 'Content-Type': 'application/xml' } }) : new Response('', { status: 204 })); }
      return nf(input, init);
    };
  }
  if (typeof window.XMLHttpRequest === 'function') {
    var oo = XMLHttpRequest.prototype.open, os = XMLHttpRequest.prototype.send;
    XMLHttpRequest.prototype.open = function(m, url){
      this.__u = typeof url === 'string' ? url : String(url || '');
      this.__b = isAdUrl(this.__u);
      if (this.__b) { record(); return; }
      return oo.apply(this, arguments);
    };
    XMLHttpRequest.prototype.send = function(){
      if (this.__b) {
        var self = this;
        setTimeout(function(){
          try {
            Object.defineProperty(self, 'readyState', { value: 4 });
            Object.defineProperty(self, 'status', { value: 200 });
            Object.defineProperty(self, 'responseText', { value: isVast(self.__u) ? '<VAST version="3.0"></VAST>' : '' });
            if (typeof self.onreadystatechange === 'function') self.onreadystatechange();
            if (typeof self.onload === 'function') self.onload();
          } catch (e) {}
        }, 5);
        return;
      }
      return os.apply(this, arguments);
    };
  }
  if (navigator && typeof navigator.sendBeacon === 'function') {
    var ob = navigator.sendBeacon.bind(navigator);
    navigator.sendBeacon = function(url, data){ if (isAdUrl(String(url || ''))) { record(); return true; } return ob(url, data); };
  }

  function guardSet(C){
    if (!C || !C.prototype || typeof C.prototype.setAttribute !== 'function') return;
    var o = C.prototype.setAttribute;
    C.prototype.setAttribute = function(n, v){
      if (typeof n === 'string' && n.toLowerCase() === 'src' && typeof v === 'string' && isAdUrl(v)) { record(); return; }
      try { return o.apply(this, arguments); } catch (e) { return undefined; }
    };
  }
  function guardSrc(C){
    if (!C || !C.prototype) return;
    try {
      var ds = Object.getOwnPropertyDescriptor(C.prototype, 'src');
      if (!ds || !ds.set || !ds.get) return;
      Object.defineProperty(C.prototype, 'src', { configurable: true, enumerable: ds.enumerable,
        get: function(){ return ds.get.call(this); },
        set: function(v){ if (typeof v === 'string' && isAdUrl(v)) { record(); return; } return ds.set.call(this, v); } });
    } catch (e) {}
  }
  guardSet(HTMLScriptElement); guardSet(HTMLIFrameElement); guardSrc(HTMLScriptElement); guardSrc(HTMLIFrameElement);

  var noop = function(){}, noopObj = { on: noop, check: noop, emitEvent: noop, setOption: noop, clearEvent: noop };
  ['DisableDevtool', 'disableDevtool', 'devtoolsDetector', 'fuckAdBlock', 'blockAdBlock', 'sniffAdBlock'].forEach(function(g){
    try { Object.defineProperty(window, g, { configurable: true, writable: true, value: g.indexOf('AdBlock') !== -1 ? noopObj : noop }); } catch (e) {}
  });

  // Transparent, near-full-screen, high z-index layers with no content only exist to swallow taps and fire pop-ups.
  function isTrap(el){
    if (!el || el.nodeType !== 1) return false;
    var tag = el.tagName;
    if (tag !== 'DIV' && tag !== 'A' && tag !== 'SPAN' && tag !== 'SECTION') return false;
    if (el.querySelector && el.querySelector('video, iframe, button, input, [role="slider"]')) return false;
    var cs = getComputedStyle(el);
    if (!cs || (cs.position !== 'fixed' && cs.position !== 'absolute')) return false;
    var z = parseInt(cs.zIndex, 10);
    if (!isFinite(z) || z < 999) return false;
    var r = el.getBoundingClientRect();
    if (r.width < (innerWidth || 1) * 0.6 || r.height < (innerHeight || 1) * 0.6) return false;
    var clear = parseFloat(cs.opacity) <= 0.05 || cs.backgroundColor === 'rgba(0, 0, 0, 0)' || cs.backgroundColor === 'transparent';
    return clear && (el.textContent || '').trim().length === 0;
  }
  function kill(el){ try { el.style.setProperty('pointer-events', 'none', 'important'); el.style.setProperty('display', 'none', 'important'); } catch (e) {} record(); }
  // Cheap on purpose: only the top two levels of the page are checked, and not more than every few seconds,
  // so the shield never delays the page's own touch handling.
  function sweep(){
    try {
      var roots = [document.body, document.documentElement], seen = 0;
      for (var r = 0; r < roots.length; r++) {
        var kids = roots[r] ? roots[r].children : [];
        for (var i = 0; i < kids.length && seen < 60; i++) {
          seen++;
          if (isTrap(kids[i])) kill(kids[i]);
          var sub = kids[i].children;
          for (var j = 0; j < sub.length && seen < 120; j++) { seen++; if (isTrap(sub[j])) kill(sub[j]); }
        }
      }
    } catch (e) {}
  }
  try {
    new MutationObserver(function(ms){
      for (var i = 0; i < ms.length; i++) {
        var add = ms[i].addedNodes;
        for (var j = 0; j < add.length; j++) {
          var n = add[j]; if (n.nodeType !== 1) continue;
          if ((n.tagName === 'SCRIPT' || n.tagName === 'IFRAME') && isAdUrl(n.getAttribute('src') || n.src || '')) { try { n.remove(); } catch (e) {} record(); continue; }
          if (n.parentElement === document.body || n.parentElement === document.documentElement || (n.parentElement && n.parentElement.parentElement === document.body)) { if (isTrap(n)) kill(n); }
        }
      }
    }).observe(document.documentElement, { childList: true, subtree: true });
  } catch (e) {}
  setInterval(sweep, 3500);
})();`;
