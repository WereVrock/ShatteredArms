// ===== render/ContextRecovery.js =====
// A lost WebGL context (screen off, sleep, GPU driver reset) leaves a blank
// canvas. three.js asks the browser for the context back and rebuilds its GL
// state; this adds what it cannot know about, and tells the player what is
// happening if the context does not come back.

const NOTICE_DELAY_MS = 800;
const RELOAD_DELAY_MS = 5000;
// A second automatic reload this soon would mean reloading does not help.
const AUTO_RELOAD_GAP_MS = 120000;
const AUTO_RELOAD_KEY = 'glAutoReloadAt';

// Browsers do not always give a context back (typically after a long spell in
// the background). Where nothing would be lost, the page reloads by itself.
let reloadIsSafe = () => false;

export function setAutoReloadCheck(check) {
  reloadIsSafe = check;
}

function autoReload() {
  if (!reloadIsSafe()) return;
  const last = Number(sessionStorage.getItem(AUTO_RELOAD_KEY)) || 0;
  if (Date.now() - last < AUTO_RELOAD_GAP_MS) return;
  sessionStorage.setItem(AUTO_RELOAD_KEY, String(Date.now()));
  console.warn('[gl] context not restored, reloading');
  window.location.reload();
}

// onLost / onRestored run after three.js's own handlers (those are registered
// in the WebGLRenderer constructor, so call this after creating the renderer).
// Returns a function that removes the listeners.
export function watchContextLoss(canvas, { onLost, onRestored } = {}) {
  let notice = null;
  let noticeTimer = null;
  let reloadTimer = null;

  // The wait only counts while the tab is in front: a hidden one may get its
  // context back on return.
  const giveUp = () => {
    if (notice) addReloadButton(notice);
    autoReload();
  };
  const armGiveUp = () => {
    clearTimeout(reloadTimer);
    if (!document.hidden) reloadTimer = setTimeout(giveUp, RELOAD_DELAY_MS);
  };

  const clear = () => {
    clearTimeout(noticeTimer);
    clearTimeout(reloadTimer);
    document.removeEventListener('visibilitychange', armGiveUp);
    if (notice) { notice.remove(); notice = null; }
  };

  const lost = (event) => {
    event.preventDefault(); // without this the context is never restored
    clear();
    console.warn('[gl] context lost');
    if (onLost) onLost();
    noticeTimer = setTimeout(() => {
      // A hidden canvas (menu or camp during a battle) needs no message.
      if (canvas.getClientRects().length > 0) notice = showNotice();
    }, NOTICE_DELAY_MS);
    document.addEventListener('visibilitychange', armGiveUp);
    armGiveUp();
  };

  const restored = () => {
    clear();
    console.warn('[gl] context restored');
    if (onRestored) onRestored();
  };

  canvas.addEventListener('webglcontextlost', lost);
  canvas.addEventListener('webglcontextrestored', restored);

  return () => {
    clear();
    canvas.removeEventListener('webglcontextlost', lost);
    canvas.removeEventListener('webglcontextrestored', restored);
  };
}

const CAUSE = 'Your browser took the graphics card away from the game. This can happen ' +
  'when the tab stays in the background, the computer or screen sleeps, or the ' +
  'graphics driver restarts.';

function showNotice() {
  const el = document.createElement('div');
  el.style.cssText = [
    'position:fixed', 'left:50%', 'top:50%', 'transform:translate(-50%,-50%)',
    'z-index:100000', 'padding:18px 24px', 'border-radius:8px',
    'width:min(380px,84vw)',
    'background:rgba(20,16,12,0.94)', 'color:#eadfc8',
    'border:1px solid #8a7448', 'font:15px/1.45 sans-serif', 'text-align:center'
  ].join(';');
  writeNotice(el, 'Graphics were interrupted', reloadIsSafe()
    ? 'Trying to get them back. If that fails, the menu reloads by itself.'
    : 'Trying to get them back...');
  document.body.appendChild(el);
  return el;
}

function writeNotice(el, title, status) {
  const lines = [title, CAUSE, status].map((text) => {
    const line = document.createElement('div');
    line.textContent = text;
    line.style.marginTop = '10px';
    return line;
  });
  lines[0].style.cssText = 'font-size:18px;font-weight:bold';
  el.replaceChildren(...lines);
}

function addReloadButton(notice) {
  if (notice.querySelector('button')) return;
  writeNotice(notice, 'Graphics could not be restored',
    'Reload the page to continue. Your campaign save is kept, but a battle in ' +
    'progress may start over. If this keeps happening, close the browser and open it again.');
  const button = document.createElement('button');
  button.textContent = 'Reload';
  button.style.cssText = 'display:block;margin:12px auto 0;padding:6px 18px;cursor:pointer';
  button.addEventListener('click', () => window.location.reload());
  notice.appendChild(button);
}
