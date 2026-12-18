// Getting up after being thrown. The sim holds the man down for
// charge.knockedDownDurationTicks + getUpTicks; the last getUpTicks are the
// climb back to his feet, shown here. Used by SoldierView.
import { CombatConfig } from '../config/CombatConfig.js';

const GET_UP_SECONDS = CombatConfig.charge.getUpTicks / CombatConfig.tickRateHz;
const TICK_SHARE = 1 / CombatConfig.charge.getUpTicks;

// On the ground (lying or rising). The state test covers views driven without a
// timer; the timer covers men whose state moved on (routing) while down.
export function isDown(s) {
  return s.state !== 'dead' && s.airborneTicksLeft <= 0 &&
    (s.state === 'knockedDown' || s.knockedDownTicksLeft > 0);
}

// 0 = still lying, 1 = on his feet. Runs on frame time so it is smooth, but
// stays within one tick of the sim (pause, game speed, multiplayer guest).
export function getUpProgress(s, previous, deltaSeconds) {
  const left = s.knockedDownTicksLeft;
  if (!(left > 0) || left > CombatConfig.charge.getUpTicks) return 0;
  const sim = 1 - left * TICK_SHARE;
  const next = previous + deltaSeconds / GET_UP_SECONDS;
  return Math.min(1, Math.max(sim, Math.min(next, sim + TICK_SHARE)));
}

function smooth(a, b, x) {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

const _pose = { roll: 0, lean: 0, rearHip: 0, rearKnee: 0, frontHip: 0, frontKnee: 0 };

// Gather the legs before rolling onto one knee. Keep the weight forward
// while the legs extend, then bring the shoulders back over the feet.
export function bipedGetUpPose(p) {
  const gather = smooth(0.02, 0.43, p);
  const push = smooth(0.48, 0.9, p);
  const straighten = smooth(0.67, 1, p);
  _pose.roll = Math.PI / 2 * (1 - smooth(0.07, 0.48, p));
  _pose.lean = 0.46 * smooth(0.21, 0.55, p) * (1 - straighten);
  _pose.rearHip = gather * (0.25 - 0.65 * push) * (1 - straighten);
  _pose.rearKnee = 1.05 * gather * (1 - straighten);
  _pose.frontHip = -1.35 * gather * (1 - push);
  _pose.frontKnee = 1.35 * gather * (1 - push);
  return _pose;
}

// The walk mesh bakes the legs into discrete poses. Use the original rig
// for this short motion so both render paths see the same continuous pose.
export function applyGetUpLegs(view, pose) {
  const left = view._legLeftPivot;
  const right = view._legRightPivot;
  if (!left || !right) return;
  const baked = view._staticLegsMesh;
  if (baked) {
    baked.visible = !pose;
    if (pose && !left.parent) view.body.add(left, right);
    if (!pose) view.body.remove(left, right);
  }
  left.rotation.x = pose?.rearHip ?? 0;
  right.rotation.x = pose?.frontHip ?? 0;
  if (view._legLeftKnee) view._legLeftKnee.rotation.x = pose?.rearKnee ?? 0;
  if (view._legRightKnee) view._legRightKnee.rotation.x = pose?.frontKnee ?? 0;
}

// Mounts get up by running their flank fall backwards (fall progress 1 -> 0).
export function mountFallProgress(p) {
  return 1 - smooth(0, 1, p);
}

export function resetMountLegs(legs) {
  if (!legs) return;
  for (const key in legs) {
    legs[key].scale.y = 1;
    legs[key].rotation.x = 0;
    legs[key].rotation.z = 0;
  }
}
