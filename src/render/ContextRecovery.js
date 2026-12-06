// ===== render/ContextRecovery.js =====
// A lost WebGL context (screen off, sleep, GPU driver reset) leaves a blank
// canvas. three.js asks the browser for the context back and rebuilds its GL
// state; this adds what it cannot know about, and tells the player what is
// happening if the context does not come back.

const NOTICE_DELAY_MS = 800;
const RELOAD_DELAY_MS = 5000;

// onLost / onRestored run after three.js's own handlers (those are registered
// in the WebGLRenderer constructor, so call this after creating the renderer).
// Returns a function that removes the listeners.
export function watchContextLoss(canvas, { onLost, onRestored } = {}) {
  let notice = null;
  let noticeTimer = null;
  let reloadTimer = null;

  const clear = () => {
    clearTimeout(noticeTimer);
    clearTimeout(reloadTimer);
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
    reloadTimer = setTimeout(() => { if (notice) addReloadButton(notice); }, RELOAD_DELAY_MS);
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

function showNotice() {
  const el = document.createElement('div');
  el.style.cssText = [
    'position:fixed', 'left:50%', 'top:50%', 'transform:translate(-50%,-50%)',
    'z-index:100000', 'padding:18px 24px', 'border-radius:8px',
    'background:rgba(20,16,12,0.94)', 'color:#eadfc8',
    'border:1px solid #8a7448', 'font:15px sans-serif', 'text-align:center'
  ].join(';');
  el.textContent = 'Graphics were interrupted. Restoring...';
  document.body.appendChild(el);
  return el;
}

function addReloadButton(notice) {
  notice.textContent = 'Graphics could not be restored.';
  const button = document.createElement('button');
  button.textContent = 'Reload';
  button.style.cssText = 'display:block;margin:12px auto 0;padding:6px 18px;cursor:pointer';
  button.addEventListener('click', () => window.location.reload());
  notice.appendChild(button);
}
