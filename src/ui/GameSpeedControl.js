// Pause button + one speed button that unfolds into every speed. Pure DOM:
// main.js owns the pause flag and the speed value, calls sync() every frame,
// and hides the control in networked battles, where the sim must stay at
// normal speed.
import { KeyBindings } from '../input/KeyBindings.js';

export const GAME_SPEEDS = [0.5, 1, 2, 3, 4, 8];

// Room for the top army bar's own toolbar, which hangs just below that bar.
const BELOW_BAR_PX = 30;

const speedText = (s) => (s === 0.5 ? '½×' : s + '×');

export class GameSpeedControl {
  constructor(parent, { onSpeed, onTogglePause }) {
    this.parent = parent;
    this.el = document.createElement('div');
    this.el.id = 'speedControl';
    this.el.style.display = 'none';

    this._pauseBtn = this._button(this.el, '❚❚', onTogglePause);
    this._speedBtn = this._button(this.el, '', () => this._setOpen(!this._open));

    this._list = document.createElement('div');
    this._list.className = 'speed-list';
    this.el.appendChild(this._list);
    this._options = GAME_SPEEDS.map((s) => this._button(this._list, speedText(s), () => {
      this._setOpen(false);
      onSpeed(s);
    }));

    parent.appendChild(this.el);
    this._setOpen(false);
    this._state = '';
    this._top = '';

    // A press anywhere else folds the list. Capture phase, because some
    // panels stop the event from bubbling.
    document.addEventListener('pointerdown', (e) => {
      if (this._open && !this.el.contains(e.target)) this._setOpen(false);
    }, true);
  }

  _button(parent, text, onClick) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = text;
    // A focused button would be clicked again by Space.
    btn.addEventListener('mousedown', (e) => e.preventDefault());
    btn.addEventListener('click', () => { btn.blur(); onClick(); });
    btn.addEventListener('mouseenter', () => this._updateTitles());
    parent.appendChild(btn);
    return btn;
  }

  _setOpen(open) {
    this._open = open;
    this._list.style.display = open ? 'flex' : 'none';
  }

  _updateTitles() {
    this._pauseBtn.title = `Pause (${KeyBindings.label('pause')})`;
    this._speedBtn.title = `Game speed. Slower ${KeyBindings.label('speedDown')} · ` +
      `faster ${KeyBindings.label('speedUp')} · ` +
      `normal ${KeyBindings.label('speedNormal')}`;
  }

  // topBarEl: an army bar docked at the top of the screen (same-device play),
  // or null. The control moves below it.
  sync(visible, speed, paused, canPause, topBarEl) {
    this._place(visible ? topBarEl : null);
    const state = `${visible}|${speed}|${paused}|${canPause}`;
    if (state === this._state) return;
    this._state = state;
    this.el.style.display = visible ? 'flex' : 'none';
    if (!visible) this._setOpen(false);
    this._pauseBtn.style.display = canPause ? '' : 'none';
    this._pauseBtn.classList.toggle('active', canPause && paused);
    this._speedBtn.textContent = speedText(speed) + ' ▾';
    this._speedBtn.classList.toggle('active', speed !== 1);
    this._options.forEach((b, i) => {
      b.classList.toggle('active', GAME_SPEEDS[i] === speed);
    });
  }

  _place(barEl) {
    const bar = barEl ? barEl.getBoundingClientRect() : null;
    const top = bar && bar.height > 0
      ? Math.round(bar.bottom + BELOW_BAR_PX - this.parent.getBoundingClientRect().top) + 'px'
      : '';
    if (top === this._top) return;
    this._top = top;
    this.el.style.top = top;
  }
}
