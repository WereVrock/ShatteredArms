// Chargob gore attack: head down and weight back, an explosive lunge that tosses
// the horns up (twisting to one side), a short hang, a front-hoof stomp.
// Render only. The body pitches about the HIND HIPS and the legs counter-rotate,
// so planted hooves stay on the ground instead of swinging through it.
// Writes horseBase rotation / position and the leg pivots; run it AFTER the
// walk cycle, which it blends over.

export const CHARGOB_ATTACK_DURATION = 0.75;

// Hip pivot of the model (ChargobBeastBuilder LEG_PIVOT_Y / LEG_Z_BACK).
const HIP_Y = 0.46;
const HIND_Z = -0.30;
const LEG_SCALE_MIN = 0.68;
const LEG_SCALE_MAX = 1.12;

// t: time in the attack. pitch: + is nose down. lunge / lift: body offset.
// tuck: 0 = front hooves planted, 1 = folded in the air. yaw / roll: horn twist
// (mirrored per attack). ease: curve of the segment ENDING at this key.
const KEYS = [
  { t: 0.00, pitch: 0, lunge: 0, lift: 0, tuck: 0, yaw: 0, roll: 0 },
  { t: 0.20, pitch: 0.19, lunge: -0.13, lift: -0.04, tuck: 0, yaw: -0.10, roll: -0.04, ease: easeOut },
  { t: 0.37, pitch: -0.36, lunge: 0.34, lift: 0.05, tuck: 1, yaw: 0.24, roll: 0.13, ease: burst },
  { t: 0.52, pitch: -0.29, lunge: 0.37, lift: 0.03, tuck: 0.8, yaw: -0.07, roll: 0.02, ease: smooth },
  { t: 0.68, pitch: 0.11, lunge: 0.24, lift: -0.05, tuck: 0, yaw: 0, roll: 0, ease: easeIn },
  { t: 1.00, pitch: 0, lunge: 0, lift: 0, tuck: 0, yaw: 0, roll: 0, ease: smooth }
];
const CHANNELS = ['pitch', 'lunge', 'lift', 'tuck', 'yaw', 'roll'];

function easeOut(u) { return u * (2 - u); }
function easeIn(u) { return u * u; }
function burst(u) { return 1 - (1 - u) * (1 - u) * (1 - u); }
function smooth(u) { return u * u * (3 - 2 * u); }

export class ChargobAttackMotion {
  constructor() {
    this._pose = { pitch: 0, lunge: 0, lift: 0, tuck: 0, yaw: 0, roll: 0 };
    // Pose the running attack started from, so a re-trigger does not pop.
    this._from = { ...this._pose };
    this._side = 1;
    this._strength = 1;
  }

  start() {
    Object.assign(this._from, this._pose);
    this._side = Math.random() < 0.5 ? -1 : 1;
    this._strength = 0.85 + Math.random() * 0.3;
  }

  // Back to rest (death, animations off, attack over).
  reset(base, legs) {
    for (const c of CHANNELS) this._pose[c] = 0;
    base.rotation.set(0, 0, 0);
    base.position.z = 0;
    if (legs) for (const key in legs) legs[key].scale.y = 1;
  }

  // p: attack progress 0..1.
  apply(base, legs, p) {
    const pose = this._sample(p);
    const sy = base.scale.y;
    const sz = base.scale.z;
    const cos = Math.cos(pose.pitch);
    const sin = Math.sin(pose.pitch);
    const py = HIP_Y * sy;
    const pz = HIND_Z * sz;
    // Offset that keeps the hind hip still while the body pitches about it.
    const offY = py - (py * cos - pz * sin) + pose.lift;
    const offZ = pz - (py * sin + pz * cos) + pose.lunge;
    // Without legs (far tier) the walk cycle never rewrites position.y.
    const bob = legs ? base.position.y : 0;

    base.rotation.set(pose.pitch, pose.yaw, pose.roll);
    base.position.y = bob + offY;
    base.position.z = offZ;
    if (!legs) return;

    // How far the leg override replaces the walk cycle.
    const k = Math.max(0, Math.min(1, p / 0.12, (1 - p) / 0.2));
    for (const key in legs) {
      const leg = legs[key];
      const front = key[0] === 'f';
      const hipHeight = offY + py * cos - leg.position.z * sz * sin;
      const tuck = front ? pose.tuck : 0;
      // World angle of the leg (+ = hoof behind the hip): hind legs trail the
      // lunge so their hooves hold the spot, front legs paw forward.
      const world = front
        ? -0.75 * tuck
        : Math.atan2(pose.lunge, py);
      const planted = Math.max(LEG_SCALE_MIN,
        Math.min(LEG_SCALE_MAX, hipHeight / (py * Math.cos(world))));
      const scale = planted * (1 - tuck) + 0.74 * tuck;
      leg.rotation.x += (world - pose.pitch - leg.rotation.x) * k;
      leg.scale.y = 1 + (scale - 1) * k;
    }
  }

  _sample(p) {
    let i = 1;
    while (i < KEYS.length - 1 && p > KEYS[i].t) i++;
    const a = KEYS[i - 1];
    const b = KEYS[i];
    const u = b.ease(Math.max(0, Math.min(1, (p - a.t) / (b.t - a.t))));
    for (const c of CHANNELS) {
      const twist = c === 'yaw' || c === 'roll' ? this._side : 1;
      const scale = c === 'tuck' ? 1 : this._strength;
      const from = i === 1 ? this._from[c] : a[c] * twist * scale;
      this._pose[c] = from + (b[c] * twist * scale - from) * u;
    }
    return this._pose;
  }
}
