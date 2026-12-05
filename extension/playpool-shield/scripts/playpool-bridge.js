/* PlayPool Shield MV3 — Bridge script notifying PlayPool UI that the extension is installed */
(function () {
  'use strict';

  function isPlayPoolPage() {
    var meta = document.querySelector('meta[name="application-name"]');
    if (meta && meta.getAttribute('content') === 'PlayPool') return true;
    return typeof document.title === 'string' && document.title.indexOf('PlayPool') !== -1;
  }

  function announce() {
    if (!isPlayPoolPage()) return;
    document.documentElement.dataset.playpoolShield = 'extension';
    document.documentElement.dataset.playpoolShieldVersion = '1.0.0';
    window.postMessage(
      {
        type: 'PLAYPOOL_COMPANION_HELLO',
        source: 'extension',
        version: '1.0.0'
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
    if (event.data.type === 'PLAYPOOL_COMPANION_PING') {
      announce();
    }
  });
})();
