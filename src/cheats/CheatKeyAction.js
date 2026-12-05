// ===== CheatKeyAction.js =====
// The cheat "C key action": a setting chosen in the cheat panel (default
// Nothing) that runs when C is pressed during a battle, at the ground point
// under the cursor. Holds the selection, the key listener and the panel
// section model; the actions themselves live in CheatKeyActions.js.
//
// attach() resets the selection to Nothing, so every battle starts clean and
// the action can only be armed through the panel (which voids campaign
// scoring when it opens).
//
// attach({
//   simulation, playerTeamId,
//   enabled(),                  gate checked on every key press
//   pickGround(clientX, clientY) -> { x, z } | null
// })

import { KEY_ACTIONS } from './CheatKeyActions.js';

export const CHEAT_KEY_ACTION_ID = 'cheat-key-action';

let selectedId = 'none';
let ctx = null;
let listening = false;
const mouse = { x: 0, y: 0 };

function isTypingTarget(t) {
  if (!t || !t.tagName) return false;
  const tag = t.tagName.toLowerCase();
  return tag === 'input' || tag === 'textarea' || tag === 'select' || t.isContentEditable === true;
}

function onKeyDown(e) {
  if (e.code !== 'KeyC' || e.repeat) return;
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (isTypingTarget(e.target)) return;
  if (!ctx || !ctx.enabled()) return;

  const action = KEY_ACTIONS.find(a => a.id === selectedId);
  if (!action || !action.run) return;

  const point = ctx.pickGround(mouse.x, mouse.y);
  if (!point) return;

  try {
    console.info('[cheat key]', action.run(ctx.simulation, ctx.playerTeamId, point));
  } catch (err) {
    console.error('[cheat key] failed', err);
  }
}

function ensureListeners() {
  if (listening) return;
  listening = true;
  window.addEventListener('mousemove', (e) => { mouse.x = e.clientX; mouse.y = e.clientY; });
  window.addEventListener('keydown', onKeyDown);
}

export const CheatKeyAction = {
  attach(context) {
    ctx = context;
    selectedId = 'none';
    ensureListeners();
  },

  setAction(id) {
    const action = KEY_ACTIONS.find(a => a.id === id);
    if (!action) return 'Unknown C key action.';
    selectedId = action.id;
    return action.run ? `C key: ${action.label}.` : 'C key: nothing.';
  },

  // Section for CheatPanelController's model.
  buildSection() {
    return {
      title: 'C key action',
      items: [{
        id: CHEAT_KEY_ACTION_ID,
        type: 'select',
        label: 'Press C in battle to:',
        description: 'Acts at the cursor. Single-player, cheat profile only. Resets to Nothing each battle.',
        options: KEY_ACTIONS.map(a => ({ value: a.id, label: a.label })),
        value: selectedId,
        enabled: true,
        note: ''
      }]
    };
  }
};