import { CombatConfig } from '../config/CombatConfig.js';
import { ChargobHerdConfig as H } from '../config/ChargobHerdConfig.js';
import { ChargobBeasts } from './ChargobBeasts.js';
import { ChargobTurn } from './ChargobTurn.js';
import { rand } from './Rng.js';

// Strays. A beast that gets strayMargin outside the handler line (between two
// neighbouring handlers of herd.crew) and keeps moving outwards for strayTime
// leaves the herd (beast.beastStray). The open front is no line. A stray takes
// no part in the herd or in combat (TargetingSystem skips it). It runs for
// strayRunDist, then walks, keeps away from the herd and bounces off the map
// edge, until a handler fetches it back (ChargobFetch). Stress (handler
// deaths, unit._chargobShock) also makes beasts bolt outright (bolt()). With strayOn off (or
// window.__chargobNoStray = true) strays count as herd again.

// How far (px) a point at distance d and angle a from the arc centre lies
// outside the handler line; -Infinity where there is no line.
function beyondLine(herd, d, a) {
  const S = H.metersPerPx;
  const crew = herd.crew;
  for (let i = 0; i < crew.length - 1; i++) {
    const x1 = (crew[i].pos.x - herd.arcX) / S;
    const z1 = (crew[i].pos.z - herd.arcZ) / S;
    const x2 = (crew[i + 1].pos.x - herd.arcX) / S;
    const z2 = (crew[i + 1].pos.z - herd.arcZ) / S;
    const a1 = Math.atan2(x1, z1);
    const span = ChargobTurn.norm(Math.atan2(x2, z2) - a1);
    if (Math.abs(span) < 1e-4 || Math.abs(span) > H.strayMaxSpan) continue;
    const f = ChargobTurn.norm(a - a1) / span;
    if (f < 0 || f > 1) continue;
    const r1 = Math.hypot(x1, z1);
    return d - (r1 + (Math.hypot(x2, z2) - r1) * f);
  }
  return -Infinity;
}

export const ChargobStray = {
  enabled() {
    if (!H.strayOn) return false;
    return !(typeof window !== 'undefined' && window.__chargobNoStray === true);
  },

  // Has the stray got away and slowed down? beast.strayRun = metres it ran.
  walking(b) {
    return (b.strayRun || 0) >= H.strayRunDist;
  },

  // Stressed beasts bolt from the herd. tick in game seconds.
  bolt(unit, herd, beasts, tick) {
    const shock = unit._chargobShock || 0;
    if (shock <= 0 || !ChargobStray.enabled()) return;
    const chance = Math.min(H.boltMax, shock * H.boltPerShock) * tick;
    for (let i = beasts.length - 1; i >= 0; i--) {
      const b = beasts[i];
      if (rand() >= chance) continue;
      ChargobStray.leave(b);
      b.strayAng = Math.atan2(b.pos.x - herd.cx, b.pos.z - herd.cz);
      beasts.splice(i, 1);
    }
  },

  // Beast `b` leaves the herd, running.
  leave(b) {
    b.beastStray = true;
    b.strayRun = 0;
    b.strayOutTime = 0;
    b.strayAng = null;
    b.state = b.state === 'engaged' ? 'marching' : b.state;
    b.targetId = null;
  },

  // Marks the beasts that broke through the line. dt in prototype seconds.
  detect(herd, beasts, dt) {
    if (!ChargobStray.enabled()) return;
    const S = H.metersPerPx;
    for (let i = beasts.length - 1; i >= 0; i--) {
      const b = beasts[i];
      const dx = (b.pos.x - herd.arcX) / S;
      const dz = (b.pos.z - herd.arcZ) / S;
      const d = Math.hypot(dx, dz);
      const outward = d > 0.01 ? ((b.herdVelX || 0) * dx + (b.herdVelZ || 0) * dz) / d : 0;
      if (outward > H.strayOutward && beyondLine(herd, d, Math.atan2(dx, dz)) > H.strayMargin) {
        b.strayOutTime = (b.strayOutTime || 0) + dt;
      } else {
        b.strayOutTime = 0;
      }
      if (b.strayOutTime > H.strayTime) {
        ChargobStray.leave(b);
        beasts.splice(i, 1);
      }
    }
  },

  // Wandering of the strays. `herd` may be null (no herd left).
  step(herd, strays, kv, dt) {
    const S = H.metersPerPx;
    const bounds = CombatConfig.mapBounds;
    const m = H.mapMargin;
    for (let i = 0; i < strays.length; i++) {
      const b = strays[i];
      if (herd && b.strayLed) {
        // A fetcher has it: it comes back towards the herd.
        const dx = herd.cx - b.pos.x;
        const dz = herd.cz - b.pos.z;
        const d = Math.hypot(dx, dz) || 1;
        const k = Math.min(1, H.straySteer * 2 * dt);
        b.herdVelX = (b.herdVelX || 0) + (dx / d * H.fetchSpeed - (b.herdVelX || 0)) * k;
        b.herdVelZ = (b.herdVelZ || 0) + (dz / d * H.fetchSpeed - (b.herdVelZ || 0)) * k;
        b.strayAng = Math.atan2(b.herdVelX, b.herdVelZ);
        ChargobBeasts.command(b, kv);
        continue;
      }
      // Runs until it has got away, then walks (marchRef = the beast walk).
      const def = b.unitTypeDef;
      const running = !ChargobStray.walking(b) && kv > 0;
      const speed = running
        ? def.baseMoveSpeed * def.runSpeedMult * CombatConfig.movement.globalSpeedScale / kv
        : H.marchRef;
      let a = b.strayAng ?? Math.atan2(b.herdVelX || 0, b.herdVelZ || 0);
      a += (rand() - 0.5) * H.strayDrift * dt;
      if (herd) {
        const dx = b.pos.x - herd.cx;
        const dz = b.pos.z - herd.cz;
        const d = Math.hypot(dx, dz) / S;
        if (d < H.strayAvoidR && d > 0.01) {
          a += ChargobTurn.norm(Math.atan2(dx, dz) - a) * H.strayAvoidTurn * dt;
        }
      }
      // A bolting beast gets up to speed at once.
      const k = Math.min(1, H.straySteer * (running ? 5 : 1) * dt);
      let vx = (b.herdVelX || 0) + (Math.sin(a) * speed - (b.herdVelX || 0)) * k;
      let vz = (b.herdVelZ || 0) + (Math.cos(a) * speed - (b.herdVelZ || 0)) * k;
      if ((b.pos.x < bounds.minX + m && vx < 0) || (b.pos.x > bounds.maxX - m && vx > 0)) {
        vx = -vx;
        a = Math.atan2(vx, vz);
      }
      if ((b.pos.z < bounds.minZ + m && vz < 0) || (b.pos.z > bounds.maxZ - m && vz > 0)) {
        vz = -vz;
        a = Math.atan2(vx, vz);
      }
      if (running) {
        b.strayRun = (b.strayRun || 0) + Math.hypot(vx, vz) * dt * S;
        b.gaitRunning = true;
      }
      b.strayAng = a;
      b.herdVelX = vx;
      b.herdVelZ = vz;
      ChargobBeasts.command(b, kv);
    }
  }
};
