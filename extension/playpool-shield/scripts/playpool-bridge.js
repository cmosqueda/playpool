/* PlayPool Shield MV3 v2.1 — Host-page bridge
 * Syncs independent Ad Blocker & Subtitle PiP toggle states live between Chrome extension and PlayPool UI.
 */
(function () {
  'use strict';

  function isPlayPoolPage() {
    var meta = document.querySelector('meta[name="application-name"]');
    if (meta && meta.getAttribute('content') === 'PlayPool') return true;
    return typeof document.title === 'string' && document.title.indexOf('PlayPool') !== -1;
  }

  var state = {
    adBlockerEnabled: true,
    pipEnabled: true
  };
  var registered = false;

  function publishHello() {
    if (!isPlayPoolPage()) return;
    document.documentElement.dataset.playpoolShield = 'extension';
    document.documentElement.dataset.playpoolShieldVersion = '2.4.0';
    document.documentElement.dataset.playpoolAdBlocker = state.adBlockerEnabled ? 'true' : 'false';
    document.documentElement.dataset.playpoolPipCapable = state.pipEnabled ? 'true' : 'false';

    var caps = ['hls-stream-capture', 'volume-boost'];
    if (state.adBlockerEnabled) caps.push('tab-popup-killer', 'nested-frame-shield');
    if (state.pipEnabled) caps.push('subtitle-extractor', 'pip-bridge', 'inframe-sub-sync');

    window.postMessage(
      {
        type: 'PLAYPOOL_COMPANION_HELLO',
        source: 'extension',
        version: '2.4.0',
        adBlockerEnabled: state.adBlockerEnabled,
        pipEnabled: state.pipEnabled,
        capabilities: caps
      },
      window.location.origin
    );
  }

  function init() {
    if (!isPlayPoolPage()) return;
    publishHello();

    if (!registered && typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.sendMessage) {
      registered = true;
      try {
        chrome.runtime.sendMessage(
          { type: 'REGISTER_PLAYPOOL_TAB', origin: window.location.origin },
          function (res) {
            if (chrome.runtime.lastError || !res) return;
            state.adBlockerEnabled = res.adBlockerEnabled !== false;
            state.pipEnabled = res.pipEnabled !== false;
            publishHello();
          }
        );
      } catch (_) {}
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }

  window.addEventListener('message', function (event) {
    if (event.origin !== window.location.origin || !event.data) return;
    if (event.data.type === 'PLAYPOOL_COMPANION_PING') {
      publishHello();
      return;
    }
    if (event.data.type === 'PLAYPOOL_ALLOW_PIP_ONCE') {
      if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.sendMessage) {
        try {
          chrome.runtime.sendMessage({ type: 'ALLOW_PIP_ONCE' });
        } catch (_) {}
      }
      return;
    }
    if (event.data.type === 'PLAYPOOL_FOCUS_TAB') {
      if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.sendMessage) {
        try {
          chrome.runtime.sendMessage({ type: 'FOCUS_PLAYPOOL_TAB' });
        } catch (_) {}
      }
    }
  });

  if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.onMessage) {
    chrome.runtime.onMessage.addListener(function (msg) {
      if (!msg) return;
      if (msg.type === 'PLAYPOOL_BG_POPUP_CLOSED') {
        window.postMessage(
          {
            type: 'PLAYPOOL_COMPANION_TELEMETRY',
            source: 'extension',
            counts: { scripts: 0, requests: 0, popups: 1, overlays: 0 }
          },
          window.location.origin
        );
      } else if (msg.type === 'PLAYPOOL_SETTINGS_CHANGED') {
        state.adBlockerEnabled = msg.adBlockerEnabled !== false;
        state.pipEnabled = msg.pipEnabled !== false;
        publishHello();
      }
    });
  }
})();
