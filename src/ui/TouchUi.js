// Page-wide touch support: marks <html> with .touch-ui (mobile.css hangs off
// that class), turns a long press on UI elements into the right-click they
// already listen for, and builds the battle toolbar. Does nothing on a PC.
import { isTouchDevice } from '../input/TouchDevice.js';
import { KeyBindings } from '../input/KeyBindings.js';
import { installOrientationButton } from './OrientationButton.js';

const HOLD_MS = 500;
const MOVE_THRESHOLD_PX = 10;

export const TouchUi = {
  init() {
    if (!isTouchDevice()) return;
    document.documentElement.classList.add('touch-ui');
    installLongPress();
    installOrientationButton();

    const hint = document.createElement('div');
    hint.className = 'touch-rotate-hint';
    hint.textContent = 'Turn your phone sideways for a better view';
    document.body.appendChild(hint);
  }
};

// Android fires contextmenu on a long press by itself, iOS Safari does not.
function installLongPress() {
  let timer = null;
  let start = null;
  let fired = false;

  const clear = () => {
    if (timer !== null) clearTimeout(timer);
    timer = null;
  };

  document.addEventListener('touchstart', (e) => {
    clear();
    fired = false;
    const target = e.target;
    if (e.touches.length !== 1 || !target.closest
        || target.closest('#renderCanvas, input, textarea')) return;
    start = { x: e.touches[0].clientX, y: e.touches[0].clientY };
    timer = setTimeout(() => {
      timer = null;
      fired = true;
      target.dispatchEvent(new MouseEvent('contextmenu', {
        button: 2, clientX: start.x, clientY: start.y, bubbles: true, cancelable: true
      }));
    }, HOLD_MS);
  }, { passive: true, capture: true });

  document.addEventListener('contextmenu', (e) => {
    if (e.isTrusted) clear();
  }, true);

  document.addEventListener('touchmove', (e) => {
    if (timer === null) return;
    const t = e.touches[0];
    if (Math.hypot(t.clientX - start.x, t.clientY - start.y) > MOVE_THRESHOLD_PX) clear();
  }, { passive: true, capture: true });

  document.addEventListener('touchend', (e) => {
    clear();
    // The lift after a long press must not also click the element.
    if (fired && e.cancelable) e.preventDefault();
    fired = false;
  }, { passive: false, capture: true });

  document.addEventListener('touchcancel', clear, true);
}

// Battle buttons for what a PC does with the keyboard or modifier keys.
export class TouchToolbar {
  constructor(selectionController) {
    this.selection = selectionController;
    this.boxMode = false;
    this.multiMode = false;

    this.el = document.createElement('div');
    this.el.className = 'touch-toolbar';
    this._button('⏯', 'Pause', () => this._pressSpace());
    this._boxBtn = this._button('▭', 'Box', () => this.setBoxMode(!this.boxMode));
    this._multiBtn = this._button('＋', 'Multi', () => this.setMultiMode(!this.multiMode));
    this._button('★', 'All', () => this._selectAll());
    this._button('✕', 'None', () => this.selection.clearSelection());
    document.body.appendChild(this.el);

    // Army-bar cards read e.shiftKey for "add to selection".
    document.addEventListener('click', (e) => {
      if (this.multiMode && e.target.closest && e.target.closest('.army-card')) {
        Object.defineProperty(e, 'shiftKey', { get: () => true });
      }
    }, true);

    // Only while no menu covers the battle.
    const menu = document.getElementById('mainMenu');
    const sync = () => { this.el.style.display = menu.classList.contains('hidden') ? 'flex' : 'none'; };
    new MutationObserver(sync).observe(menu, { attributes: true, attributeFilter: ['class'] });
    sync();
  }

  setBoxMode(on) {
    this.boxMode = on;
    this._boxBtn.classList.toggle('on', on);
  }

  setMultiMode(on) {
    this.multiMode = on;
    this._multiBtn.classList.toggle('on', on);
  }

  _button(icon, label, onClick) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.innerHTML = `<span>${icon}</span><small>${label}</small>`;
    btn.addEventListener('click', onClick);
    this.el.appendChild(btn);
    return btn;
  }

  _pressSpace() {
    const init = { code: KeyBindings.code('pause'), bubbles: true, cancelable: true };
    window.dispatchEvent(new KeyboardEvent('keydown', init));
    window.dispatchEvent(new KeyboardEvent('keyup', init));
  }

  _selectAll() {
    this.selection.clearSelection();
    for (const u of this.selection.unitsById.values()) {
      if (u.getAliveSoldiers().length > 0) this.selection.selectUnit(u, true);
    }
  }
}
