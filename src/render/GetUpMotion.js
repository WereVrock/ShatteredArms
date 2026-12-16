// Getting up after being thrown. The sim holds the man down for
// charge.knockedDownDurationTicks + getUpTicks; the last getUpTicks are the
// climb back to his feet, shown here. Used by SoldierView.
import { CombatConfig } from '../config/CombatConfig.js';
import { KNEEL_STAGE_CROUCH, KNEEL_STAGE_KNEEL } from './KneelPose.js?v=leap-tuck';

const GET_UP_SECONDS = CombatConfig.charge.getUpTicks / CombatConfig.tickRateHz;
const TICK_SHARE = 1 / CombatConfig.charge.getUpTicks;
const TORSO_LEAN_RAD = 0.45;
const CROUCH_DROP = 0.4;          // share of the full kneel drop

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

const _pose = { roll: 0, lean: 0, legStage: -1, drop: 0 };

// Foot soldier: roll off his side onto one knee, crouch, stand.
//   roll      group rotation.z        lean   forward torso pitch
//   legStage  KneelPose stage or -1   drop   share of the full kneel drop
export function bipedGetUpPose(p) {
  _pose.roll = Math.PI / 2 * (1 - smooth(0.05, 0.6, p));
  _pose.lean = TORSO_LEAN_RAD * smooth(0.1, 0.45, p) * (1 - smooth(0.6, 1, p));
  const kneeling = p >= 0.15 && p < 0.68;
  const crouching = p >= 0.68 && p < 0.92;
  _pose.legStage = kneeling ? KNEEL_STAGE_KNEEL : crouching ? KNEEL_STAGE_CROUCH : -1;
  // Body height eases continuously (leg stages are discrete, the drop must not pop).
  _pose.drop = smooth(0.1, 0.35, p) * (1 - (1 - CROUCH_DROP) * smooth(0.55, 0.75, p)) *
    (1 - smooth(0.8, 1, p));
  return _pose;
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
