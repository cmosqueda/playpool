/* PlayPool Shield MV3 v2 — Background Service Worker
 * 1) Tracks active PlayPool tabs registered by playpool-bridge.js
 * 2) Instantly closes ANY popup / pop-under tab spawned from a PlayPool tab (even unknown rotating ad domains!)
 * 3) Tracks DNR network-layer + tab-level popup blocks and relays live stats to PlayPool
 */

const STORAGE_KEY = 'playpoolShieldStats';

// Map<tabId, origin> of active PlayPool tabs
const playpoolTabs = new Map();
// Map<openerTabId, expiresAtMs> grace window when user clicks PiP + CC
const pipAllowedUntil = new Map();
// Set<tabId> of verified Document PiP tabs that must never be killed
const allowedPipTabs = new Set();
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

async function isDocumentPipTab(tab, openerTabId) {
  if (!tab || !tab.id) return false;
  if (allowedPipTabs.has(tab.id)) return true;

  // 1) Explicit grace signal from PlayPool's PiP + CC button click
  const graceUntil = pipAllowedUntil.get(openerTabId) || 0;
  if (Date.now() <= graceUntil) {
    allowedPipTabs.add(tab.id);
    return true;
  }

  // 2) Title set by PlayPool Document PiP
  if (typeof tab.title === 'string' && tab.title.includes('PlayPool PiP')) {
    allowedPipTabs.add(tab.id);
    return true;
  }

  // 3) Check Chrome window metadata (Document PiP windows report type 'picture-in-picture' or alwaysOnTop)
  if (typeof tab.windowId === 'number') {
    try {
      const win = await chrome.windows.get(tab.windowId);
      if (win && (win.type === 'picture-in-picture' || win.alwaysOnTop === true)) {
        allowedPipTabs.add(tab.id);
        return true;
      }
    } catch {
      // ignore
    }
  }

  return false;
}

async function killSpawnedAdTab(tabId, openerTabId, targetUrl) {
  if (allowedPipTabs.has(tabId)) return;
  try {
    await chrome.tabs.remove(tabId);
    await incrementStat('popupTabsClosed', 1);
    await notifyPlayPoolPopupClosed(openerTabId, targetUrl);
    try {
      await chrome.tabs.update(openerTabId, { active: true });
    } catch {
      // ignore focus failure
    }
  } catch {
    // tab may have already closed
  }
}

// Instant tab-level popup / pop-under killer (preserves PlayPool's Document PiP window!)
chrome.tabs.onCreated.addListener(async (tab) => {
  if (!shieldEnabled || !tab.id || !tab.openerTabId) return;
  const openerOrigin = playpoolTabs.get(tab.openerTabId);
  if (!openerOrigin) return;

  const targetUrl = tab.pendingUrl || tab.url || '';
  if (isAllowedPopupUrl(targetUrl, openerOrigin)) return;
  if (await isDocumentPipTab(tab, tab.openerTabId)) return;

  // If URL is blank/about:blank, wait briefly (140ms) so Document PiP handshake/window type settles
  if (!targetUrl || targetUrl === 'about:blank') {
    const createdTabId = tab.id;
    const openerId = tab.openerTabId;
    setTimeout(async () => {
      if (allowedPipTabs.has(createdTabId)) return;
      try {
        const fresh = await chrome.tabs.get(createdTabId);
        if (!fresh) return;
        const freshUrl = fresh.pendingUrl || fresh.url || '';
        if (isAllowedPopupUrl(freshUrl, openerOrigin)) return;
        if (await isDocumentPipTab(fresh, openerId)) return;
        await killSpawnedAdTab(createdTabId, openerId, freshUrl);
      } catch {
        // tab already closed
      }
    }, 140);
    return;
  }

  // Known third-party ad/redirect URL: kill immediately (0ms)
  await killSpawnedAdTab(tab.id, tab.openerTabId, targetUrl);
});

// Secondary catch via webNavigation.onCreatedNavigationTarget (fires before navigation commits)
if (chrome.webNavigation && chrome.webNavigation.onCreatedNavigationTarget) {
  chrome.webNavigation.onCreatedNavigationTarget.addListener(async (details) => {
    if (!shieldEnabled || !details.tabId || !details.sourceTabId) return;
    const openerOrigin = playpoolTabs.get(details.sourceTabId);
    if (!openerOrigin) return;
    if (allowedPipTabs.has(details.tabId)) return;

    const targetUrl = details.url || '';
    if (isAllowedPopupUrl(targetUrl, openerOrigin)) return;
    if (!targetUrl || targetUrl === 'about:blank') return; // Handled safely by tabs.onCreated with PiP check

    const graceUntil = pipAllowedUntil.get(details.sourceTabId) || 0;
    if (Date.now() <= graceUntil) {
      try {
        const tab = await chrome.tabs.get(details.tabId);
        if (await isDocumentPipTab(tab, details.sourceTabId)) return;
      } catch {
        // continue
      }
    }

    await killSpawnedAdTab(details.tabId, details.sourceTabId, targetUrl);
  });
}

// Prevent top-level PlayPool tab cleanup & clean up PiP tab tracking
chrome.tabs.onRemoved.addListener((tabId) => {
  playpoolTabs.delete(tabId);
  pipAllowedUntil.delete(tabId);
  allowedPipTabs.delete(tabId);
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

  if (msg && msg.type === 'ALLOW_PIP_ONCE' && sender.tab && sender.tab.id) {
    pipAllowedUntil.set(sender.tab.id, Date.now() + 3000);
    sendResponse({ ok: true });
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
