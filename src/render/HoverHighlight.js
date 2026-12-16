// Marks the SoldierViews under the mouse so SoldierInstancer outlines them
// (green friendly, red enemy). Input sets the target; the renderer calls
// apply() once per frame before the instancer rebuilds. Setting
// `soldierHighlight` (default on) switches it off live.
import { SettingsStore } from '../ui/settings/SettingsStore.js';
import { highlightMembers } from './HighlightMembers.js';

export class HoverHighlight {
  constructor() {
    this._spec = null;
    this._lit = new Map(); // view -> kind
  }

  // spec: see HighlightMembers.js, or null to clear.
  set(spec) {
    this._spec = spec;
  }

  apply(views) {
    const on = SettingsStore.get().soldierHighlight !== false;
    const next = new Map();
    if (on && this._spec) {
      for (const s of highlightMembers(this._spec)) {
        const view = views.get(s.id);
        if (view) next.set(view, this._spec.kind);
      }
    }
    for (const [view] of this._lit) {
      if (!next.has(view)) {
        view._highlight = null;
        view._dirty = true;
      }
    }
    for (const [view, kind] of next) {
      if (view._highlight !== kind) {
        view._highlight = kind;
        view._dirty = true;
      }
    }
    this._lit = next;
  }
}
