/* PlayPool Shield MV3 — Background service worker tracking network-layer DNR blocks */
const STORAGE_KEY = 'playpoolShieldStats';

async function incrementNetworkBlocks(delta = 1) {
  try {
    const data = await chrome.storage.local.get(STORAGE_KEY);
    const current = data[STORAGE_KEY] || { networkBlocked: 0, enabled: true };
    current.networkBlocked = (current.networkBlocked || 0) + delta;
    await chrome.storage.local.set({ [STORAGE_KEY]: current });
  } catch {
    // ignore storage errors
  }
}

if (chrome.declarativeNetRequest && chrome.declarativeNetRequest.onRuleMatchedDebug) {
  chrome.declarativeNetRequest.onRuleMatchedDebug.addListener(() => {
    void incrementNetworkBlocks(1);
  });
}

chrome.runtime.onInstalled.addListener(async () => {
  const existing = await chrome.storage.local.get(STORAGE_KEY);
  if (!existing[STORAGE_KEY]) {
    await chrome.storage.local.set({
      [STORAGE_KEY]: { networkBlocked: 0, enabled: true }
    });
  }
});

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg && msg.type === 'GET_STATS') {
    chrome.storage.local.get(STORAGE_KEY).then((data) => {
      sendResponse(data[STORAGE_KEY] || { networkBlocked: 0, enabled: true });
    });
    return true;
  }

  if (msg && msg.type === 'TOGGLE_SHIELD') {
    (async () => {
      const enabled = Boolean(msg.enabled);
      await chrome.declarativeNetRequest.updateEnabledRulesets(
        enabled
          ? { enableRulesetIds: ['playpool_ad_rules'] }
          : { disableRulesetIds: ['playpool_ad_rules'] }
      );
      const data = await chrome.storage.local.get(STORAGE_KEY);
      const current = data[STORAGE_KEY] || { networkBlocked: 0, enabled: true };
      current.enabled = enabled;
      await chrome.storage.local.set({ [STORAGE_KEY]: current });
      sendResponse(current);
    })();
    return true;
  }
  return false;
});
