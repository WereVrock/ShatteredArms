// Render-only running motion for foot soldiers: a bounce with a flight phase,
// a torso twist against the stride, and a forward lean that grows with speed.
// No sim state is written; the sim only says WHO runs (soldier.gaitRunning).
//
// Two styles, blended by SoldierView so a gait change never pops:
//   run    - a long, even stride: moderate bounce, torso twists freely.
//   charge - a running man with a personal enemy target (soldier.targetId):
//            lower and harder lean, longer flight, head down so little twist.
//
// Phase convention (SoldierModelComposer.computeLegPoseParts): the legs swing
// by sin(p) and cross (one knee tucked, feet together) at p = 0, pi. Both feet
// are far apart, i.e. the flight moment, at p = pi/2, 3pi/2. So the body is at
// its highest at max leg spread (|sin p|) and lowest as the legs cross.
import { toSimSpeed } from '../config/SpeedScale.js';

// Bounce height (world units), twist (rad) and lean (rad) per style.
export const RUN_STYLE = Object.freeze({
  run:    { stride: 1.75, bob: 0.075, twist: 0.11, leanBase: 0.07, leanSpeed: 0.10 },
  charge: { stride: 2.05, bob: 0.105, twist: 0.05, leanBase: 0.20, leanSpeed: 0.12 }
});

// Run speed of an ordinary infantryman (design space) used to normalise the
// measured ground speed into 0..1.2 for the lean.
const REF_RUN_DESIGN_SPEED = 3.0;

// Sign of the twist: left shoulder forward while the left leg is back.
// Flip to -1 if the torso ever looks like it turns WITH the hips.
const TWIST_SIGN = -1;

// Heavy bodies barely leave the ground, light ones bounce more.
export function weightFactor(typeDef) {
  const m = typeDef && typeof typeDef.mass === 'number' && typeDef.mass > 0 ? typeDef.mass : 1;
  return Math.max(0.45, Math.min(1.3, 1 / Math.sqrt(m)));
}

// 0 = not running, 1 = run, 2 = charge. Routing men run in panic: plain run.
export function runKind(s) {
  if (s.gaitRunning !== true) return 0;
  if (s.state === 'routing' || s.state === 'shattered') return 1;
  return s.targetId != null && s.state !== 'idle' ? 2 : 1;
}

export function speedK(groundSpeed) {
  return Math.max(0, Math.min(1.2, groundSpeed / toSimSpeed(REF_RUN_DESIGN_SPEED)));
}

// Forward lean target for a given blend of styles (0 walk, 1 run) and charge
// share (0 run, 1 charge).
export function leanTarget(runMix, chargeMix, k) {
  const r = RUN_STYLE.run, c = RUN_STYLE.charge;
  const lr = r.leanBase + r.leanSpeed * k;
  const lc = c.leanBase + c.leanSpeed * k;
  return runMix * (lr + (lc - lr) * chargeMix);
}

// Stride length (world units per full cycle) for the current mix.
export function strideLength(walkStride, runMix, chargeMix) {
  const r = RUN_STYLE.run.stride, c = RUN_STYLE.charge.stride;
  const run = r + (c - r) * chargeMix;
  return walkStride + (run - walkStride) * runMix;
}

// { bob, twist } for the stride phase p (radians). `amp` is the leg-swing
// settle factor 0..1 so a stopping man's bounce dies with his stride.
const _out = { bob: 0, twist: 0 };
export function runPose(p, runMix, chargeMix, amp, weight) {
  if (runMix <= 0 || amp <= 0) { _out.bob = 0; _out.twist = 0; return _out; }
  const r = RUN_STYLE.run, c = RUN_STYLE.charge;
  const bobAmp = r.bob + (c.bob - r.bob) * chargeMix;
  const twistAmp = r.twist + (c.twist - r.twist) * chargeMix;
  const sn = Math.sin(p);
  const k = runMix * amp;
  _out.bob = bobAmp * weight * k * Math.pow(Math.abs(sn), 0.8);
  _out.twist = TWIST_SIGN * twistAmp * weight * k * sn;
  return _out;
}
