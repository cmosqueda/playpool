const badgeEl = document.getElementById('statusBadge');
const countEl = document.getElementById('blockedCount');
const popupEl = document.getElementById('popupCount');
const toggleBtn = document.getElementById('toggleBtn');

let currentEnabled = true;

function render(stats) {
  currentEnabled = stats.enabled !== false;
  countEl.textContent = String(stats.networkBlocked || 0);
  popupEl.textContent = String(stats.popupTabsClosed || 0);
  badgeEl.textContent = currentEnabled ? 'Active' : 'Paused';
  badgeEl.className = currentEnabled ? 'badge' : 'badge off';
  toggleBtn.textContent = currentEnabled ? 'Pause Shield' : 'Resume Shield';
  toggleBtn.className = currentEnabled ? '' : 'off';
}

chrome.runtime.sendMessage({ type: 'GET_STATS' }, (res) => {
  if (res) render(res);
});

toggleBtn.addEventListener('click', () => {
  chrome.runtime.sendMessage({ type: 'TOGGLE_SHIELD', enabled: !currentEnabled }, (res) => {
    if (res) render(res);
  });
});
