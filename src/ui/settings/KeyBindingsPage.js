// Body of Settings → Controls: one row per rebindable action. Click a key
// button, then press the new key (Escape cancels).
import { KeyBindings, KEY_SECTIONS } from '../../input/KeyBindings.js';

export class KeyBindingsPage {
  // buildSectionHeader comes from SettingsPanel so the page matches the others.
  constructor(buildSectionHeader) {
    this._buttons = new Map();
    this._waitingId = null;
    this._onKeyDown = (e) => this._capture(e);

    this.el = document.createElement('div');
    const note = document.createElement('div');
    note.textContent =
      'Click a key, then press the new one. A key already in use is swapped. ' +
      'Ctrl + group key saves a group, Shift adds to it.';
    Object.assign(note.style, { fontSize: '12px', opacity: '0.6', lineHeight: '1.35' });
    this.el.appendChild(note);

    for (const section of KEY_SECTIONS) {
      this.el.appendChild(buildSectionHeader(section.title));
      for (const action of section.actions) this.el.appendChild(this._row(action));
    }

    const reset = this._button('Reset to defaults');
    reset.style.marginTop = '10px';
    reset.addEventListener('click', () => {
      this.cancel();
      KeyBindings.reset();
      this._refresh();
    });
    this.el.appendChild(reset);
    this._refresh();
  }

  _row(action) {
    const row = document.createElement('div');
    Object.assign(row.style, {
      display: 'flex',
      justifyContent: 'space-between',
      alignItems: 'center',
      padding: '6px',
      borderBottom: '1px solid #2a2f3a',
      fontSize: '14px'
    });
    const text = document.createElement('span');
    text.textContent = action.label;
    row.appendChild(text);

    const btn = this._button('');
    btn.style.minWidth = '92px';
    btn.addEventListener('click', () => this._startCapture(action.id));
    this._buttons.set(action.id, btn);
    row.appendChild(btn);
    return row;
  }

  _button(text) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = text;
    Object.assign(btn.style, {
      background: '#2a2f3a',
      color: '#e8e8e8',
      border: '1px solid #384050',
      borderRadius: '4px',
      padding: '3px 10px',
      fontSize: '13px',
      fontFamily: 'inherit',
      cursor: 'pointer'
    });
    return btn;
  }

  _startCapture(id) {
    this.cancel();
    this._waitingId = id;
    this._buttons.get(id).textContent = 'Press a key…';
    this._buttons.get(id).blur();
    // Window capture phase: runs before every game key handler.
    window.addEventListener('keydown', this._onKeyDown, true);
  }

  _capture(e) {
    e.preventDefault();
    e.stopImmediatePropagation();
    if (e.code !== 'Escape') {
      if (!KeyBindings.isBindable(e.code)) return;
      KeyBindings.bind(this._waitingId, e.code);
    }
    this.cancel();
  }

  // Also called by SettingsPanel when the page is left or the dialog closed.
  cancel() {
    window.removeEventListener('keydown', this._onKeyDown, true);
    this._waitingId = null;
    this._refresh();
  }

  _refresh() {
    for (const [id, btn] of this._buttons) btn.textContent = KeyBindings.label(id);
  }
}
