import { ChargobHerdConfig as H } from '../config/ChargobHerdConfig.js';

// Fear and handler control. With enough handlers per beast the beasts fear
// nothing; the fewer handlers, the more they shy away from near enemies.
// Handler deaths shock the herd (unit._chargobShock), beast deaths do not.

function clamp01(v) {
  return v < 0 ? 0 : (v > 1 ? 1 : v);
}

export const ChargobFear = {
  control(handlers, beasts) {
    if (beasts <= 0) return 1;
    return clamp01((handlers / beasts - H.ctrlNone) / (H.ctrlFull - H.ctrlNone));
  },

  updateShock(unit, dt) {
    let shock = Math.max(0, (unit._chargobShock || 0) - H.shockDecay * dt);
    const soldiers = unit.soldiers;
    for (let i = 0; i < soldiers.length; i++) {
      const s = soldiers[i];
      if (s.isAlive() || s.chargobDeathSeen) continue;
      s.chargobDeathSeen = true;
      if (H.handlerValue) shock += H.shockAdd;
    }
    unit._chargobShock = shock;
  },

  // Fear acceleration (px/s^2) of beast `b` into `out`. `enemies` are the
  // enemies near the herd.
  force(unit, herd, b, enemies, out) {
    out.x = 0;
    out.z = 0;
    const loose = 1 - herd.control;
    if (!H.fear || loose <= 0) return out;
    const S = H.metersPerPx;
    for (let i = 0; i < enemies.length; i++) {
      const dx = (b.pos.x - enemies[i].pos.x) / S;
      const dz = (b.pos.z - enemies[i].pos.z) / S;
      const d = Math.hypot(dx, dz);
      if (d >= H.fearR || d < 0.01) continue;
      const w = (1 - d / H.fearR) * H.fearF;
      out.x += dx / d * w;
      out.z += dz / d * w;
    }
    const mag = Math.hypot(out.x, out.z);
    if (mag <= 0) return out;
    const k = Math.min(1, H.fearMax / mag)
      * H.fearK * (1 + (unit._chargobShock || 0) * H.shockFear)
      * loose * (1 + loose * H.looseBoost);
    out.x *= k;
    out.z *= k;
    return out;
  }
};
