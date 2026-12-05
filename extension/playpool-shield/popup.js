const badgeEl = document.getElementById('statusBadge');
const countEl = document.getElementById('blockedCount');
const popupEl = document.getElementById('popupCount');
const adSwitch = document.getElementById('adSwitch');
const pipSwitch = document.getElementById('pipSwitch');

let adEnabled = true;
let pipEnabled = true;

function render(stats) {
  adEnabled = stats.adBlockerEnabled !== false;
  pipEnabled = stats.pipEnabled !== false;

  countEl.textContent = String(stats.networkBlocked || 0);
  popupEl.textContent = String(stats.popupTabsClosed || 0);
  adSwitch.setAttribute('aria-checked', adEnabled ? 'true' : 'false');
  pipSwitch.setAttribute('aria-checked', pipEnabled ? 'true' : 'false');

  if (adEnabled && pipEnabled) {
    badgeEl.textContent = 'All Active';
    badgeEl.className = 'badge';
  } else if (adEnabled || pipEnabled) {
    badgeEl.textContent = adEnabled ? 'Ad Block Only' : 'PiP Only';
    badgeEl.className = 'badge partial';
  } else {
    badgeEl.textContent = 'Paused';
    badgeEl.className = 'badge off';
  }
}

chrome.runtime.sendMessage({ type: 'GET_STATS' }, (res) => {
  if (res) render(res);
});

adSwitch.addEventListener('click', () => {
  chrome.runtime.sendMessage(
    { type: 'SET_FLAGS', adBlockerEnabled: !adEnabled },
    (res) => {
      if (res) render(res);
    }
  );
});

pipSwitch.addEventListener('click', () => {
  chrome.runtime.sendMessage(
    { type: 'SET_FLAGS', pipEnabled: !pipEnabled },
    (res) => {
      if (res) render(res);
    }
  );
});
