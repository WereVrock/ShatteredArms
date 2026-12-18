// Everything a SoldierView can be made to play, and which of it a given unit
// really has. An entry only says how the SIM would put a soldier into that
// situation; whether the unit has the animation is measured (detectAnimations
// plays it on a hidden copy and looks for any part moving differently from
// idle). So no per-unit rules here: a new animation is one entry, and every
// unit that reacts to it lists it by itself.
import * as THREE from 'three';
import { SoldierView } from './SoldierView.js';
import { Gait } from '../sim/Gait.js';
import { CombatConfig } from '../config/CombatConfig.js';

// Entry fields: move ('walk' | 'run'), every + fire(view) for one-shot
// triggers, drive(soldier, seconds) for state held over time.
export const ANIMATIONS = [
  { id: 'idle', label: 'Idle' },
  { id: 'walk', label: 'Walk', move: 'walk' },
  { id: 'run', label: 'Run', move: 'run', drive: (s) => { s.gaitRunning = true; } },
  { id: 'attack', label: 'Attack (loop)', every: 1.1, fire: (v) => v.triggerAttackAnim() },
  { id: 'block', label: 'Block (shield flash)', every: 1.1, fire: (v) => v.triggerBlockFlash() },
  {
    id: 'root', label: 'Shield root (loop)',
    // Plant, hold, pull out. Front rank only, as in battle (RootSystem).
    drive: (s, t) => {
      const p = t % 4;
      s.rootActive = s.unitTypeDef.canRoot === true && s.hasShield &&
        (s.formationRank || 0) === 0 && p > 0.5 && p < 3;
    }
  },
  { id: 'command', label: 'Officer command', every: 2.4, fire: (v) => v.triggerCommandGesture() },
  {
    id: 'ranged', label: 'Bow / crossbow draw',
    // One draw cycle: cooldown counts down while the string is drawn.
    drive: (s, t) => {
      const cycle = 45;
      const phase = (t * 15) % (cycle + 10);
      s.state = 'ranged';
      // A megabow carrier kneels and swings the bow over (CrewFireControl).
      if (s.crewRole === 'carrier') s.crewPlanted = true;
      s.bowDrawMaxTicks = cycle;
      s.attackCooldownTicks = phase < cycle ? Math.max(1, cycle - phase) : 0;
    }
  },
  { id: 'channel', label: 'Animator channel', drive: (s) => { s.channelProgress = 1; } },
  { id: 'spear', label: 'Spear raised', drive: (s) => { s.spearRaiseAmount = 1; } },
  { id: 'rout', label: 'Routing (flag)', drive: (s) => { s.isRouting = !s.isUndead; } },
  {
    id: 'knocked', label: 'Knocked down + get up (loop)',
    // Lie 1 s, rise 1 s, stand 1 s.
    drive: (s, t) => {
      const p = t % 3;
      s.state = p < 2 ? 'knockedDown' : 'idle';
      s.knockedDownTicksLeft = p < 2 ? Math.ceil((2 - p) * CombatConfig.charge.getUpTicks) : 0;
    }
  },
  {
    id: 'death', label: 'Death (loop)',
    drive: (s, t) => { const p = t % 4.2; s.state = p > 0.6 ? 'dead' : 'idle'; }
  }
];

export function resetPose(s) {
  s.state = 'idle';
  s.knockedDownTicksLeft = 0;
  s.isRouting = false;
  s.spearRaiseAmount = 0;
  s.gaitRunning = false;
  s.channelProgress = 0;
  s.rootActive = false;
  s.attackCooldownTicks = 0;
  if (s.crewRole === 'carrier') s.crewPlanted = false;
}

export function moveSpeedOf(anim, soldier) {
  if (!anim.move || !soldier) return 0;
  const base = soldier.effectiveMoveSpeed || 1.5;
  return anim.move === 'run' ? base * Gait.runSpeedMult(soldier.unitTypeDef) : base;
}

// Advances the animation from `prev` to `t` seconds (prev < 0 on the first
// frame). Call before the views sync.
export function playAnimation(anim, soldiers, views, prev, t) {
  if (anim.drive) for (const s of soldiers) anim.drive(s, t);
  if (anim.fire && (prev < 0 || Math.floor(t / anim.every) !== Math.floor(prev / anim.every))) {
    for (const v of views) anim.fire(v);
  }
}

const STEP = 0.1;
const STEPS = 24;
const TOLERANCE = 0.025;          // above the idle breathing swell
const EMPTY = new Map();

// Pose of every visible part at this instant, relative to where the man stands.
function snapshot(view) {
  const out = [];
  const visit = (o) => {
    if (!o.visible) return;
    const root = o === view.group;
    out.push({
      key: o.uuid + ':' + (o.geometry ? o.geometry.uuid : ''),
      values: [
        o.position.x - (root ? view.soldier.pos.x : 0), o.position.y,
        o.position.z - (root ? view.soldier.pos.z : 0),
        // Idle breathing stretches the body's height; it is not a signal.
        o.rotation.x, o.rotation.y, o.rotation.z, o.scale.x,
        o === view.body ? 1 : o.scale.y, o.scale.z
      ]
    });
    for (const child of o.children) visit(child);
  };
  visit(view.group);
  return out;
}

function differs(a, b) {
  if (a.length !== b.length) return true;
  return a.some((part, i) => part.key !== b[i].key ||
    part.values.some((v, k) => Math.abs(v - b[i].values[k]) > TOLERANCE));
}

// Plays `anim` on the view and hands each frame to `onFrame`; true from it stops.
function run(view, anim, onFrame) {
  const s = view.soldier;
  const x = s.pos.x;
  resetPose(s);
  for (let i = 0; i < STEPS; i++) {
    const t = i * STEP;
    playAnimation(anim, [s], [view], i === 0 ? -1 : t - STEP, t);
    s.pos.x += moveSpeedOf(anim, s) * STEP;
    view._forceSync = true;
    view.sync(ORIGIN, EMPTY, STEP);
    if (onFrame(snapshot(view), i)) break;
  }
  s.pos.x = x;
  resetPose(s);
}

const ORIGIN = new THREE.Vector3();

// The ANIMATIONS entries that visibly do something for this unit at this model
// tier. `unit` must be a throwaway copy: its soldiers get posed and killed.
export function detectAnimations(unit, tier) {
  // One man of each kind that can behave differently.
  const kinds = new Map();
  for (const s of unit.soldiers) {
    const key = `${s.officer}|${(s.formationRank || 0) === 0}|${s.crewRole}`;
    if (!kinds.has(key)) kinds.set(key, s);
  }

  const scene = new THREE.Scene();
  const makeView = (s) => {
    const view = new SoldierView(s, scene);
    view._maybeUpdateLod = () => {};
    if (tier !== view._tier) view._buildModel(tier);
    view.setAimTarget(s.pos.x + 20, s.pos.z);
    return view;
  };

  const found = new Set(['idle']);
  for (const s of kinds.values()) {
    // Fresh view per animation: swings and deaths leave state behind. The
    // idle baseline is recorded on the same view, so part ids match.
    for (const anim of ANIMATIONS) {
      if (found.has(anim.id)) continue;
      const view = makeView(s);
      const idle = [];
      run(view, ANIMATIONS[0], (frame) => { idle.push(frame); return false; });
      run(view, anim, (frame, i) => {
        if (!differs(frame, idle[i])) return false;
        found.add(anim.id);
        return true;
      });
      view.dispose(scene);
    }
  }
  return ANIMATIONS.filter((a) => found.has(a.id));
}
