// Rebindable keyboard controls. Values are KeyboardEvent.code strings, so they
// follow the physical key and Shift does not change them. Only the player's
// changes are stored (SettingsStore.keyBindings); '' means unbound.
// Modifiers are not bindable: Ctrl/Shift + a group key assign / add.
import { SettingsStore } from '../ui/settings/SettingsStore.js';

export const GROUP_COUNT = 9;

export const KEY_SECTIONS = [
  { title: 'Battle', actions: [
    { id: 'pause', label: 'Pause', code: 'Space' },
    { id: 'speedDown', label: 'Slower', code: 'Minus' },
    { id: 'speedUp', label: 'Faster', code: 'Equal' },
    { id: 'speedNormal', label: 'Normal speed', code: 'Digit0' }
  ] },
  { title: 'Camera (arrow keys always work)', actions: [
    { id: 'camForward', label: 'Move up', code: 'KeyW' },
    { id: 'camBack', label: 'Move down', code: 'KeyS' },
    { id: 'camLeft', label: 'Move left', code: 'KeyA' },
    { id: 'camRight', label: 'Move right', code: 'KeyD' }
  ] },
  { title: 'Unit groups', actions: [
    { id: 'makeSquad', label: 'Join selected cards into a squad', code: 'KeyF' },
    ...Array.from({ length: GROUP_COUNT }, (_, i) => (
      { id: 'group' + (i + 1), label: 'Group ' + (i + 1), code: 'Digit' + (i + 1) }
    ))
  ] }
];

const ACTIONS = KEY_SECTIONS.flatMap((s) => s.actions);

// Keys with a fixed job: menu, modifiers, debug inspect, arrow panning.
const RESERVED = /^(Escape|Tab|KeyG|Arrow|Control|Shift|Alt|Meta|OS)/;

const NAMES = {
  Space: 'Space', Minus: '-', Equal: '=', Backquote: '`', BracketLeft: '[',
  BracketRight: ']', Semicolon: ';', Quote: "'", Comma: ',', Period: '.',
  Slash: '/', Backslash: '\\', Backspace: 'Backspace', Enter: 'Enter'
};

export const KeyBindings = {
  code(id) {
    const saved = SettingsStore.get().keyBindings;
    if (saved && typeof saved[id] === 'string') return saved[id];
    const action = ACTIONS.find((a) => a.id === id);
    return action ? action.code : '';
  },

  matches(e, id) {
    const code = this.code(id);
    return code !== '' && e.code === code;
  },

  // 1..9 when the event is a group key, else 0.
  groupFor(e) {
    for (let n = 1; n <= GROUP_COUNT; n++) {
      if (this.matches(e, 'group' + n)) return n;
    }
    return 0;
  },

  isBindable(code) {
    return !!code && !RESERVED.test(code);
  },

  // A key does one thing: any other action holding it takes this action's old
  // key, so nothing is lost by accident.
  bind(id, code) {
    if (!this.isBindable(code)) return;
    const old = this.code(id);
    const next = { ...(SettingsStore.get().keyBindings || {}) };
    for (const a of ACTIONS) {
      if (a.id !== id && this.code(a.id) === code) next[a.id] = old;
    }
    next[id] = code;
    SettingsStore.set('keyBindings', next);
  },

  reset() {
    SettingsStore.set('keyBindings', {});
  },

  name(code) {
    if (!code) return '—';
    if (NAMES[code]) return NAMES[code];
    return code.replace(/^Key|^Digit/, '').replace(/^Numpad/, 'Num ');
  },

  label(id) {
    return this.name(this.code(id));
  }
};

// True while the key press belongs to a text field.
export function isTypingTarget(t) {
  if (!t) return false;
  if (t.isContentEditable || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT') return true;
  return t.tagName === 'INPUT' && !/^(checkbox|radio|range|button)$/.test(t.type);
}
