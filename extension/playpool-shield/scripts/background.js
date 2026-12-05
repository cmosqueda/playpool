/* PlayPool Shield MV3 v2.1 — Background Service Worker
 * Supports independent toggles for:
 *  1) adBlockerEnabled — MV3 DNR 100-rule network filter + tab-level popup killer + embed ad blocker
 *  2) pipEnabled       — Subtitle extractor + interactive Document PiP media bridge
 */

const STORAGE_KEY = 'playpoolShieldStats';

const playpoolTabs = new Map(); // Map<tabId, origin>
const pipAllowedUntil = new Map(); // Map<openerTabId, expiresAtMs>
const allowedPipTabs = new Set(); // Set<tabId>

let adBlockerEnabled = true;
let pipEnabled = true;

async function loadState() {
  try {
    const data = await chrome.storage.local.get(STORAGE_KEY);
    const saved = data[STORAGE_KEY] || {};
    const legacyEnabled = saved.enabled !== false;
    const state = {
      networkBlocked: saved.networkBlocked || 0,
      popupTabsClosed: saved.popupTabsClosed || 0,
      adBlockerEnabled:
        typeof saved.adBlockerEnabled === 'boolean' ? saved.adBlockerEnabled : legacyEnabled,
      pipEnabled: typeof saved.pipEnabled === 'boolean' ? saved.pipEnabled : true
    };
    adBlockerEnabled = state.adBlockerEnabled;
    pipEnabled = state.pipEnabled;
    return state;
  } catch {
    return {
      networkBlocked: 0,
      popupTabsClosed: 0,
      adBlockerEnabled: true,
      pipEnabled: true
    };
  }
}

async function saveState(patch) {
  const current = await loadState();
  const next = { ...current, ...patch };
  adBlockerEnabled = next.adBlockerEnabled;
  pipEnabled = next.pipEnabled;
  try {
    await chrome.storage.local.set({ [STORAGE_KEY]: next });
  } catch {
    // ignore
  }
  return next;
}

async function incrementStat(field, delta = 1) {
  const current = await loadState();
  return saveState({ [field]: (current[field] || 0) + delta });
}

async function broadcastSettingsToPlayPoolTabs(state) {
  for (const tabId of playpoolTabs.keys()) {
    try {
      await chrome.tabs.sendMessage(tabId, {
        type: 'PLAYPOOL_SETTINGS_CHANGED',
        adBlockerEnabled: state.adBlockerEnabled,
        pipEnabled: state.pipEnabled
      });
    } catch {
      // tab may have navigated away
    }
  }
}

function isAllowedPopupUrl(rawUrl, openerOrigin) {
  if (!rawUrl || rawUrl === 'about:blank') return false;
  if (rawUrl.startsWith('chrome://') || rawUrl.startsWith('chrome-extension://')) return true;
  if (openerOrigin && rawUrl.startsWith(openerOrigin)) return true;
  try {
    const parsed = new URL(rawUrl);
    const h = parsed.hostname.toLowerCase();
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
    // ignore
  }
}

async function isDocumentPipTab(tab, openerTabId) {
  if (!tab || !tab.id) return false;
  if (allowedPipTabs.has(tab.id)) return true;

  const graceUntil = pipAllowedUntil.get(openerTabId) || 0;
  if (Date.now() <= graceUntil) {
    allowedPipTabs.add(tab.id);
    return true;
  }

  if (typeof tab.title === 'string' && tab.title.includes('PlayPool PiP')) {
    allowedPipTabs.add(tab.id);
    return true;
  }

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
      // ignore
    }
  } catch {
    // tab may have already closed
  }
}

chrome.tabs.onCreated.addListener(async (tab) => {
  if (!adBlockerEnabled || !tab.id || !tab.openerTabId) return;
  const openerOrigin = playpoolTabs.get(tab.openerTabId);
  if (!openerOrigin) return;

  const targetUrl = tab.pendingUrl || tab.url || '';
  if (isAllowedPopupUrl(targetUrl, openerOrigin)) return;
  if (await isDocumentPipTab(tab, tab.openerTabId)) return;

  if (!targetUrl || targetUrl === 'about:blank') {
    const createdTabId = tab.id;
    const openerId = tab.openerTabId;
    setTimeout(async () => {
      if (allowedPipTabs.has(createdTabId) || !adBlockerEnabled) return;
      try {
        const fresh = await chrome.tabs.get(createdTabId);
        if (!fresh) return;
        const freshUrl = fresh.pendingUrl || fresh.url || '';
        if (isAllowedPopupUrl(freshUrl, openerOrigin)) return;
        if (await isDocumentPipTab(fresh, openerId)) return;
        await killSpawnedAdTab(createdTabId, openerId, freshUrl);
      } catch {
        // already closed
      }
    }, 140);
    return;
  }

  await killSpawnedAdTab(tab.id, tab.openerTabId, targetUrl);
});

if (chrome.webNavigation && chrome.webNavigation.onCreatedNavigationTarget) {
  chrome.webNavigation.onCreatedNavigationTarget.addListener(async (details) => {
    if (!adBlockerEnabled || !details.tabId || !details.sourceTabId) return;
    const openerOrigin = playpoolTabs.get(details.sourceTabId);
    if (!openerOrigin) return;
    if (allowedPipTabs.has(details.tabId)) return;

    const targetUrl = details.url || '';
    if (isAllowedPopupUrl(targetUrl, openerOrigin)) return;
    if (!targetUrl || targetUrl === 'about:blank') return;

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
  const state = await loadState();
  await chrome.declarativeNetRequest.updateEnabledRulesets(
    state.adBlockerEnabled
      ? { enableRulesetIds: ['playpool_ad_rules'] }
      : { disableRulesetIds: ['playpool_ad_rules'] }
  );
});

void loadState();

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg && msg.type === 'REGISTER_PLAYPOOL_TAB' && sender.tab && sender.tab.id) {
    if (typeof msg.origin === 'string' && msg.origin.startsWith('http')) {
      playpoolTabs.set(sender.tab.id, msg.origin);
    }
    loadState().then((state) => {
      sendResponse({
        ok: true,
        adBlockerEnabled: state.adBlockerEnabled,
        pipEnabled: state.pipEnabled
      });
    });
    return true;
  }

  if (msg && msg.type === 'ALLOW_PIP_ONCE' && sender.tab && sender.tab.id) {
    pipAllowedUntil.set(sender.tab.id, Date.now() + 3000);
    sendResponse({ ok: true });
    return false;
  }

  if (msg && msg.type === 'FOCUS_PLAYPOOL_TAB' && sender.tab && sender.tab.id) {
    chrome.tabs.update(sender.tab.id, { active: true }).catch(() => {});
    if (typeof sender.tab.windowId === 'number') {
      chrome.windows.update(sender.tab.windowId, { focused: true }).catch(() => {});
    }
    sendResponse({ ok: true });
    return false;
  }

  if (msg && msg.type === 'GET_STATS') {
    loadState().then((stats) => sendResponse(stats));
    return true;
  }

  if (msg && msg.type === 'SET_FLAGS') {
    (async () => {
      const patch = {};
      if (typeof msg.adBlockerEnabled === 'boolean') {
        patch.adBlockerEnabled = msg.adBlockerEnabled;
      }
      if (typeof msg.pipEnabled === 'boolean') {
        patch.pipEnabled = msg.pipEnabled;
      }
      const next = await saveState(patch);
      if (typeof msg.adBlockerEnabled === 'boolean') {
        await chrome.declarativeNetRequest.updateEnabledRulesets(
          next.adBlockerEnabled
            ? { enableRulesetIds: ['playpool_ad_rules'] }
            : { disableRulesetIds: ['playpool_ad_rules'] }
        );
      }
      await broadcastSettingsToPlayPoolTabs(next);
      sendResponse(next);
    })();
    return true;
  }

  return false;
});
