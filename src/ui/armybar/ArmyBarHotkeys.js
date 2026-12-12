// Unit group keys for the army bar. Keys are rebindable (input/KeyBindings.js);
// by default group keys are 1..9:
//   Ctrl/Cmd + group          assign selected units to the group
//   Ctrl/Cmd + Shift + group  add selected units to the group
//   group                     select the group
//   Shift + group             add the group to the current selection
//   double-tap group          also centre the camera on the group
//   makeSquad key             join the selected cards into a squad
// The behaviour itself lives in ArmyBarActions (shared with the squad tabs).
//
// One listener per owner element: #armyBar is reused across battles, so a
// new view replaces the previous view's listener. A hidden bar (turn-based
// local multiplayer) does not react to keys.

import { ArmyBarActions } from './ArmyBarActions.js';
import { KeyBindings, isTypingTarget } from '../../input/KeyBindings.js';

const activeByOwner = new WeakMap();

export class ArmyBarHotkeys {
  constructor({ owner, groups, getUnits, selectionController, onUnitFocus, onMakeSquad }) {
    this.owner = owner;
    this.onMakeSquad = onMakeSquad;
    this.actions = new ArmyBarActions({
      groups,
      getUnits,
      selectionController,
      onUnitFocus
    });
    this._onKeyDown = (e) => this._handleKeyDown(e);
  }

  attach() {
    const previous = activeByOwner.get(this.owner);
    if (previous && previous !== this) previous.dispose();
    activeByOwner.set(this.owner, this);
    document.addEventListener('keydown', this._onKeyDown);
  }

  dispose() {
    document.removeEventListener('keydown', this._onKeyDown);
    if (activeByOwner.get(this.owner) === this) activeByOwner.delete(this.owner);
  }

  _handleKeyDown(e) {
    if (e.repeat || e.altKey) return;
    if (this.owner.style.display === 'none') return;
    if (isTypingTarget(e.target)) return;

    const ctrl = e.ctrlKey || e.metaKey;
    if (!ctrl && KeyBindings.matches(e, 'makeSquad')) {
      if (this.onMakeSquad) this.onMakeSquad();
      return;
    }

    const group = KeyBindings.groupFor(e);
    if (!group) return;

    if (ctrl) {
      // Stops the browser's own Ctrl+digit tab switch.
      e.preventDefault();
      this.actions.assignSelected(group, e.shiftKey);
      return;
    }

    this.actions.recall(group, e.shiftKey);
  }
}
