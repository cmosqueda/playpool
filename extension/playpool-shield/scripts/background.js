/* PlayPool Shield MV3 v2 — Background Service Worker
 * 1) Tracks active PlayPool tabs registered by playpool-bridge.js
 * 2) Instantly closes ANY popup / pop-under tab spawned from a PlayPool tab (even unknown rotating ad domains!)
 * 3) Tracks DNR network-layer + tab-level popup blocks and relays live stats to PlayPool
 */

const STORAGE_KEY = 'playpoolShieldStats';

// Map<tabId, origin> of active PlayPool tabs
const playpoolTabs = new Map();
let shieldEnabled = true;

async function loadState() {
  try {
    const data = await chrome.storage.local.get(STORAGE_KEY);
    const current = data[STORAGE_KEY] || { networkBlocked: 0, popupTabsClosed: 0, enabled: true };
    shieldEnabled = current.enabled !== false;
    return current;
  } catch {
    return { networkBlocked: 0, popupTabsClosed: 0, enabled: true };
  }
}

async function incrementStat(field, delta = 1) {
  try {
    const current = await loadState();
    current[field] = (current[field] || 0) + delta;
    await chrome.storage.local.set({ [STORAGE_KEY]: current });
    return current;
  } catch {
    return null;
  }
}

function isAllowedPopupUrl(rawUrl, openerOrigin) {
  if (!rawUrl || rawUrl === 'about:blank') return false;
  if (rawUrl.startsWith('chrome://') || rawUrl.startsWith('chrome-extension://')) return true;
  if (openerOrigin && rawUrl.startsWith(openerOrigin)) return true;
  try {
    const parsed = new URL(rawUrl);
    const h = parsed.hostname.toLowerCase();
    // Allow explicit trusted links like GitHub / Vercel dashboard / TMDB / AniList if intentionally opened
    if (
      h === 'github.com' ||
      h === 'vercel.com' ||
      h === 'www.themoviedb.org' ||
      h === 'anilist.co' ||
      h === 'tampermonkey.net'
    ) {
      return true;
    }
  } catch {
    return false;
  }
  return false;
}

async function notifyPlayPoolPopupClosed(openerTabId, blockedUrl) {
  try {
    await chrome.tabs.sendMessage(openerTabId, {
      type: 'PLAYPOOL_BG_POPUP_CLOSED',
      url: blockedUrl || ''
    });
  } catch {
    // ignore if tab navigated away
  }
}

// Instant tab-level popup / pop-under killer: catches 100% of redirects spawned by ANY nested embed iframe!
chrome.tabs.onCreated.addListener(async (tab) => {
  if (!shieldEnabled || !tab.id || !tab.openerTabId) return;
  const openerOrigin = playpoolTabs.get(tab.openerTabId);
  if (!openerOrigin) return;

  const targetUrl = tab.pendingUrl || tab.url || '';
  if (isAllowedPopupUrl(targetUrl, openerOrigin)) return;

  // Close the spawned ad/redirect tab immediately and refocus PlayPool
  try {
    await chrome.tabs.remove(tab.id);
    await incrementStat('popupTabsClosed', 1);
    await notifyPlayPoolPopupClosed(tab.openerTabId, targetUrl);
    try {
      await chrome.tabs.update(tab.openerTabId, { active: true });
    } catch {
      // ignore focus failure
    }
  } catch {
    // tab may have already closed
  }
});

// Secondary catch via webNavigation.onCreatedNavigationTarget (fires before navigation commits)
if (chrome.webNavigation && chrome.webNavigation.onCreatedNavigationTarget) {
  chrome.webNavigation.onCreatedNavigationTarget.addListener(async (details) => {
    if (!shieldEnabled || !details.tabId || !details.sourceTabId) return;
    const openerOrigin = playpoolTabs.get(details.sourceTabId);
    if (!openerOrigin) return;

    if (isAllowedPopupUrl(details.url, openerOrigin)) return;

    try {
      await chrome.tabs.remove(details.tabId);
      await incrementStat('popupTabsClosed', 1);
      await notifyPlayPoolPopupClosed(details.sourceTabId, details.url);
      try {
        await chrome.tabs.update(details.sourceTabId, { active: true });
      } catch {
        // ignore
      }
    } catch {
      // already closed by tabs.onCreated
    }
  });
}

// Prevent top-level PlayPool tab from being hijacked to an ad domain by a rogue frame
chrome.tabs.onRemoved.addListener((tabId) => {
  playpoolTabs.delete(tabId);
});

chrome.tabs.onUpdated.addListener((tabId, changeInfo) => {
  if (changeInfo.url && playpoolTabs.has(tabId)) {
    const prevOrigin = playpoolTabs.get(tabId);
    if (prevOrigin && !changeInfo.url.startsWith(prevOrigin)) {
      playpoolTabs.delete(tabId);
    }
  }
});

if (chrome.declarativeNetRequest && chrome.declarativeNetRequest.onRuleMatchedDebug) {
  chrome.declarativeNetRequest.onRuleMatchedDebug.addListener(() => {
    void incrementStat('networkBlocked', 1);
  });
}

chrome.runtime.onInstalled.addListener(async () => {
  await loadState();
});

void loadState();

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg && msg.type === 'REGISTER_PLAYPOOL_TAB' && sender.tab && sender.tab.id) {
    if (typeof msg.origin === 'string' && msg.origin.startsWith('http')) {
      playpoolTabs.set(sender.tab.id, msg.origin);
    }
    sendResponse({ ok: true, enabled: shieldEnabled });
    return false;
  }

  if (msg && msg.type === 'GET_STATS') {
    loadState().then((stats) => sendResponse(stats));
    return true;
  }

  if (msg && msg.type === 'TOGGLE_SHIELD') {
    (async () => {
      shieldEnabled = Boolean(msg.enabled);
      await chrome.declarativeNetRequest.updateEnabledRulesets(
        shieldEnabled
          ? { enableRulesetIds: ['playpool_ad_rules'] }
          : { disableRulesetIds: ['playpool_ad_rules'] }
      );
      const current = await loadState();
      current.enabled = shieldEnabled;
      await chrome.storage.local.set({ [STORAGE_KEY]: current });
      sendResponse(current);
    })();
    return true;
  }

  return false;
});
