// Phone only: turns the screen between horizontal (default) and vertical.
// Browsers allow an orientation lock only in fullscreen and only after a tap,
// so the first tap enters fullscreen and every entry into fullscreen applies
// the chosen orientation. iPhone Safari has no lock at all: the button then
// just says so.

const STORAGE_KEY = 'shatteredArms.screenOrientation';

const ICON = `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
  <rect x="8" y="9" width="8" height="13" rx="1.5"/>
  <path d="M3 11a8 8 0 0 1 8-8"/>
  <polyline points="8,1 11,3 9,6"/>
</svg>`;

function loadChoice() {
  try {
    return localStorage.getItem(STORAGE_KEY) === 'portrait' ? 'portrait' : 'landscape';
  } catch {
    return 'landscape';
  }
}

function saveChoice(choice) {
  try {
    localStorage.setItem(STORAGE_KEY, choice);
  } catch { /* private mode: the choice lasts for this visit only */ }
}

function isFullscreen() {
  return !!(document.fullscreenElement || document.webkitFullscreenElement);
}

async function enterFullscreen() {
  if (isFullscreen()) return;
  const el = document.documentElement;
  if (el.requestFullscreen) await el.requestFullscreen();
  else if (el.webkitRequestFullscreen) await el.webkitRequestFullscreen();
}

export function installOrientationButton() {
  let choice = loadChoice();

  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'touch-orient';
  button.innerHTML = ICON;
  document.body.appendChild(button);

  const notice = document.createElement('div');
  notice.className = 'touch-orient-notice';
  document.body.appendChild(notice);
  let noticeTimer = null;
  const showNotice = (text) => {
    notice.textContent = text;
    notice.classList.add('show');
    clearTimeout(noticeTimer);
    noticeTimer = setTimeout(() => notice.classList.remove('show'), 2500);
  };

  const sync = () => {
    document.documentElement.classList.toggle('touch-vertical', choice === 'portrait');
    button.title = choice === 'portrait' ? 'Switch to horizontal' : 'Switch to vertical';
  };

  // Resolves false where the browser cannot turn the screen.
  const lock = async () => {
    try {
      await screen.orientation.lock(choice);
      return true;
    } catch {
      return false;
    }
  };

  const apply = async () => {
    try {
      await enterFullscreen();
    } catch { /* refused: the lock below fails and reports it */ }
    return lock();
  };

  button.addEventListener('click', async () => {
    choice = choice === 'portrait' ? 'landscape' : 'portrait';
    saveChoice(choice);
    sync();
    if (!(await apply())) showNotice('This browser cannot turn the screen. Rotate your phone.');
  });

  // The default takes effect with the first tap, once per visit, so leaving
  // fullscreen afterwards stays left.
  const onFirstTap = (e) => {
    document.removeEventListener('click', onFirstTap, true);
    if (e.target.closest && e.target.closest('.fs-toggle, .touch-orient')) return;
    apply();
  };
  document.addEventListener('click', onFirstTap, true);

  const onFullscreenChange = () => { if (isFullscreen()) lock(); };
  document.addEventListener('fullscreenchange', onFullscreenChange);
  document.addEventListener('webkitfullscreenchange', onFullscreenChange);

  sync();
}
