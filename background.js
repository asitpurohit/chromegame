const GAME_URL = chrome.runtime.getURL("game.html");
const AD_FEED_URL = "https://raw.githubusercontent.com/asitpurohit/chromegame/main/ads.json";

async function syncAdsInBackground() {
  try {
    const res = await fetch(AD_FEED_URL, { cache: "no-store" });
    const data = await res.json();
    if (Array.isArray(data.ads) && data.ads.length > 0) {
      await chrome.storage.local.set({ rubout_ads: data.ads });
    }
  } catch (_) {}
}

chrome.runtime.onInstalled.addListener(() => {
  syncAdsInBackground();
  chrome.alarms.create("syncAds", { periodInMinutes: 240 });
});

chrome.runtime.onStartup.addListener(syncAdsInBackground);
chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === "syncAds") syncAdsInBackground();
});

const OFFLINE_ERRORS = new Set([
  "net::ERR_INTERNET_DISCONNECTED",
  "net::ERR_NETWORK_CHANGED",
  "net::ERR_NAME_NOT_RESOLVED"
]);

// Open game automatically when a main frame fails to load due to being offline
chrome.webNavigation.onErrorOccurred.addListener((details) => {
  if (details.frameId !== 0) return;
  if (!OFFLINE_ERRORS.has(details.error)) return;
  if (details.url.startsWith(GAME_URL)) return;

  // Only redirect when browser actually reports offline (or ERR_INTERNET_DISCONNECTED)
  if (details.error === "net::ERR_INTERNET_DISCONNECTED" || !navigator.onLine) {
    const target = `${GAME_URL}?from=${encodeURIComponent(details.url)}`;
    chrome.tabs.update(details.tabId, { url: target });
  }
});

// Clicking the extension toolbar icon opens the game in a new tab
chrome.action.onClicked.addListener(() => {
  chrome.tabs.create({ url: GAME_URL });
});
