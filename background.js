/** Badge state + first-run defaults. No site is enabled by default. */

importScripts("common.js");
const { BADGE_COLOR, localDefaults, hostOf } = TZL;

async function isEnabled(host) {
  if (!host) return false;
  const { sites = {} } = await chrome.storage.sync.get("sites");
  return !!(sites[host] && sites[host].enabled);
}

async function refreshBadge(tabId, url) {
  const on = await isEnabled(hostOf(url));
  await chrome.action.setBadgeText({ tabId, text: on ? "ON" : "" });
  await chrome.action.setBadgeBackgroundColor({ tabId, color: BADGE_COLOR });
}

chrome.tabs.onUpdated.addListener((tabId, info, tab) => {
  if (info.status === "complete" || info.url) refreshBadge(tabId, tab.url || "");
});

chrome.tabs.onActivated.addListener(async ({ tabId }) => {
  try {
    const tab = await chrome.tabs.get(tabId);
    refreshBadge(tabId, tab.url || "");
  } catch {}
});

chrome.runtime.onInstalled.addListener(async () => {
  const { defaults, sites } = await chrome.storage.sync.get(["defaults", "sites"]);
  const patch = {};
  if (!defaults) patch.defaults = localDefaults();
  if (!sites) patch.sites = {};
  if (Object.keys(patch).length) await chrome.storage.sync.set(patch);
});
