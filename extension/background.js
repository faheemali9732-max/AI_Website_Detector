/* Minimal MV3 service worker: stores extension defaults without background traffic interception or tracking. */
chrome.runtime.onInstalled.addListener(() => {
  chrome.storage.local.get(['apiBaseUrl', 'appBaseUrl', 'remoteScanConsent'], (existing) => {
    chrome.storage.local.set({
      apiBaseUrl: existing.apiBaseUrl || 'http://localhost:5000/api/v1',
      appBaseUrl: existing.appBaseUrl || 'http://localhost:5173',
      remoteScanConsent: Boolean(existing.remoteScanConsent),
    });
  });
});
