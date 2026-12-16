// ===== src/render/IdleBreath.js =====
// Idle breathing: a standing soldier's body stretches a little, up and down.
// Render only.
//
// The value is stepped, not continuous: SoldierView.sync skips a soldier whose
// look did not change, and the instancer re-walks only the ones that did. So a
// level is part of that dirty check, and a still man costs a full sync only a
// few times a second.

import { EXPERIMENTAL_TIER } from './LodConfig.js';

const PERIOD_SECONDS = 3.4;
const AMPLITUDE = 0.008;       // body height, +- this fraction
const STEPS = 5;               // levels each way from rest
const FARTHEST_TIER = 2;       // beyond this it is too small to see

// Integer level in [-STEPS, STEPS]; 0 is rest. `time` is the view's own clock
// (stops when the battle is paused), `seed` keeps a line out of unison.
export function idleBreathLevel(soldier, time, seed, tier, attacking) {
  if (attacking || (tier > FARTHEST_TIER && tier !== EXPERIMENTAL_TIER)) return 0;
  if (soldier.state !== 'idle' || soldier.isUndead) return 0;
  const phase = (seed % 97) * 0.37;
  return Math.round(Math.sin(time * Math.PI * 2 / PERIOD_SECONDS + phase) * STEPS);
}

export function applyIdleBreath(body, level) {
  body.scale.y = 1 + (level / STEPS) * AMPLITUDE;
}
