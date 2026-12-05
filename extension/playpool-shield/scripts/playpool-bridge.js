/* PlayPool Shield MV3 v2 — Host-page bridge
 * Announces extension presence to PlayPool UI, registers this tab with the background
 * tab-level popup killer, and relays closed-popup telemetry back to the page.
 */
(function () {
  'use strict';

  function isPlayPoolPage() {
    var meta = document.querySelector('meta[name="application-name"]');
    if (meta && meta.getAttribute('content') === 'PlayPool') return true;
    return typeof document.title === 'string' && document.title.indexOf('PlayPool') !== -1;
  }

  var registered = false;

  function announce() {
    if (!isPlayPoolPage()) return;
    document.documentElement.dataset.playpoolShield = 'extension';
    document.documentElement.dataset.playpoolShieldVersion = '2.0.1';
    document.documentElement.dataset.playpoolPipCapable = 'true';

    window.postMessage(
      {
        type: 'PLAYPOOL_COMPANION_HELLO',
        source: 'extension',
        version: '2.0.1',
        capabilities: ['tab-popup-killer', 'nested-frame-shield', 'subtitle-extractor', 'pip-bridge']
      },
      window.location.origin
    );

    if (!registered && typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.sendMessage) {
      registered = true;
      try {
        chrome.runtime.sendMessage({
          type: 'REGISTER_PLAYPOOL_TAB',
          origin: window.location.origin
        });
      } catch (_) {}
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', announce, { once: true });
  } else {
    announce();
  }

  window.addEventListener('message', function (event) {
    if (event.origin !== window.location.origin || !event.data) return;
    if (event.data.type === 'PLAYPOOL_COMPANION_PING') {
      announce();
      return;
    }
    if (event.data.type === 'PLAYPOOL_ALLOW_PIP_ONCE') {
      if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.sendMessage) {
        try {
          chrome.runtime.sendMessage({ type: 'ALLOW_PIP_ONCE' });
        } catch (_) {}
      }
    }
  });

  if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.onMessage) {
    chrome.runtime.onMessage.addListener(function (msg) {
      if (msg && msg.type === 'PLAYPOOL_BG_POPUP_CLOSED') {
        window.postMessage(
          {
            type: 'PLAYPOOL_COMPANION_TELEMETRY',
            source: 'extension',
            counts: { scripts: 0, requests: 0, popups: 1, overlays: 0 }
          },
          window.location.origin
        );
      }
    });
  }
})();
