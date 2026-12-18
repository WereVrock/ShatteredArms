// Fresh Incognito: close every incognito window, then open a new one on the same link.
// Link = active tab of the focused incognito window; falls back to DEFAULT_URL.
const DEFAULT_URL = 'http://localhost:8014/';

async function freshIncognito() {
  if (!(await chrome.extension.isAllowedIncognitoAccess())) {
    // Without this the extension cannot see incognito windows at all.
    chrome.tabs.create({ url: 'chrome://extensions/?id=' + chrome.runtime.id });
    return;
  }
  const wins = (await chrome.windows.getAll({ populate: true })).filter((w) => w.incognito);
  const src = wins.find((w) => w.focused) || wins[0];
  const tab = src && src.tabs && (src.tabs.find((t) => t.active) || src.tabs[0]);
  const url = tab && /^https?:/.test(tab.url || '') ? tab.url : DEFAULT_URL;

  // Close first: the incognito session (cookies, storage) only ends when the LAST window closes.
  for (const w of wins) {
    try { await chrome.windows.remove(w.id); } catch (e) { /* already gone */ }
  }
  if (wins.length) await new Promise((r) => setTimeout(r, 400));
  await chrome.windows.create({ incognito: true, url, focused: true, state: src ? src.state : 'normal' });
}

chrome.action.onClicked.addListener(freshIncognito);
chrome.commands.onCommand.addListener((c) => { if (c === 'fresh-incognito') freshIncognito(); });
