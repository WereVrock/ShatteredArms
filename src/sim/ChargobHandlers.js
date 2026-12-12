import { CombatConfig } from '../config/CombatConfig.js';
import { ChargobHerdConfig as H } from '../config/ChargobHerdConfig.js';
import { ChargobBody } from './ChargobBody.js';
import { rand } from './Rng.js';

// Small helpers of the handler side of the chargob herd. The arc round the
// herd is ChargobRing; goading is ChargobPoke.
//
// Handlers claimed this tick for other work (goad jobs) are listed in
// unit._busyHandlers (see begin()).
//
// A working handler walks to a spot with walkTo(): MovementSystem follows
// soldier.herdWalk while herdWalkSet is true.

function usable(s) {
  if (!s || !s.isAlive()) return false;
  const st = s.state;
  return st !== 'routing' && st !== 'shattered' && st !== 'knockedDown' && st !== 'engaged';
}

const _vel = { x: 0, z: 0 };

export const ChargobHandlers = {
  usable,

  // Handlers never walk into the enemy: bends the velocity (px/s) of handler
  // `h` so that it does not close in below keepOff, and backs him out when an
  // enemy is nearer than that. Returns a shared scratch object.
  keepOff(h, vx, vz, enemies) {
    const S = H.metersPerPx;
    const far = H.keepOff + H.keepSoft;
    for (let i = 0; enemies && i < enemies.length; i++) {
      const dx = (h.pos.x - enemies[i].pos.x) / S;
      const dz = (h.pos.z - enemies[i].pos.z) / S;
      const d2 = dx * dx + dz * dz;
      if (d2 >= far * far || d2 < 1e-4) continue;
      const d = Math.sqrt(d2);
      const nx = dx / d;
      const nz = dz / d;
      const closing = vx * nx + vz * nz;
      if (closing < 0) {
        const k = Math.min(1, (far - d) / Math.max(1, H.keepSoft));
        vx -= closing * k * nx;
        vz -= closing * k * nz;
      }
      if (d < H.keepOff) {
        vx += nx * (H.keepOff - d) * H.handSteer;
        vz += nz * (H.keepOff - d) * H.handSteer;
      }
    }
    _vel.x = vx;
    _vel.z = vz;
    return _vel;
  },

  // Walks handler `h` with the velocity (px/s) for this tick. kv = metres per
  // second of one px/s, dt = this tick in prototype seconds.
  glide(h, vx, vz, enemies, kv, dt, walkSpeed) {
    const v = ChargobHandlers.keepOff(h, vx, vz, enemies);
    let x = v.x;
    let z = v.z;
    let speed = Math.hypot(x, z);
    if (speed > H.handSpeed) {
      x *= H.handSpeed / speed;
      z *= H.handSpeed / speed;
      speed = H.handSpeed;
    }
    if (speed < H.handRest) {
      x = 0;
      z = 0;
      speed = 0;
    }
    if (speed * kv > walkSpeed) ChargobHandlers.run(h);
    const S = H.metersPerPx;
    ChargobHandlers.walkTo(h, h.pos.x + x * dt * S, h.pos.z + z * dt * S, speed * kv);
    ChargobHandlers.holdSlot(h);
  },

  // Moves the point `p` (world) out of the keepOff circle of every enemy.
  keepPointOff(p, enemies) {
    const r = H.keepOff * H.metersPerPx;
    for (let i = 0; enemies && i < enemies.length; i++) {
      const dx = p.x - enemies[i].pos.x;
      const dz = p.z - enemies[i].pos.z;
      const d = Math.hypot(dx, dz);
      if (d >= r || d < 0.01) continue;
      p.x = enemies[i].pos.x + dx / d * r;
      p.z = enemies[i].pos.z + dz / d * r;
    }
    return p;
  },

  begin(unit) {
    if (!unit._busyHandlers) unit._busyHandlers = new Set();
    unit._busyHandlers.clear();
    const soldiers = unit.soldiers;
    for (let i = 0; i < soldiers.length; i++) {
      const s = soldiers[i];
      s.herdWalkSet = false;
      if (s.herdRunSet) {
        s.herdRunSet = false;
        s.gaitRunning = false;
      }
    }
  },

  // `speed` (m/s) replaces the handler's own pace; null = its own.
  walkTo(h, x, z, speed = null) {
    if (!h.herdWalk) h.herdWalk = { x: 0, z: 0 };
    h.herdWalk.x = x;
    h.herdWalk.z = z;
    const max = h.unitTypeDef.herdMaxSpeed;
    h.herdSpeed = speed !== null && max
      ? Math.min(speed, max * CombatConfig.movement.globalSpeedScale)
      : speed;
    h.herdWalkSet = true;
  },

  // Slot = own position, so nothing else pulls the handler anywhere.
  holdSlot(h) {
    h.formationSlot.x = h.pos.x;
    h.formationSlot.z = h.pos.z;
  },

  run(h) {
    h.herdRunSet = true;
    h.gaitRunning = true;
  },

  // Run until close to the work spot, then walk (hysteresis).
  tug(h, dist) {
    const c = CombatConfig.chargob;
    if (h.herdTug) {
      if (dist > c.tugReleaseDist) h.herdTug = false;
    } else if (dist < c.tugEngageDist) {
      h.herdTug = true;
    }
    if (!h.herdTug) ChargobHandlers.run(h);
  },

  // Marks the handlers an enemy has reached: they may hit back
  // (soldier.herdSelfSave, read by TargetingSystem). They never back away.
  markSelfSave(handlers, enemies) {
    const reach = CombatConfig.engagementRange;
    const r2 = reach * reach;
    for (let i = 0; i < handlers.length; i++) {
      const h = handlers[i];
      for (let k = 0; k < enemies.length; k++) {
        const dx = enemies[k].pos.x - h.pos.x;
        const dz = enemies[k].pos.z - h.pos.z;
        if (dx * dx + dz * dz <= r2) {
          h.herdSelfSave = true;
          break;
        }
      }
    }
  },

  // Living beasts of the unit, the things goading handlers walk round.
  obstacles(unit, out) {
    out.length = 0;
    const companions = unit.companions;
    for (let i = 0; i < companions.length; i++) {
      if (!companions[i].isAlive()) continue;
      ChargobBody.pushObstaclePoints(companions[i], out);
    }
    return out;
  },

  // Writes into `out` the point to walk to on the way from (px, pz) to
  // (qx, qz): the target itself, or a point beside the first beast that
  // stands on the way.
  steer(px, pz, qx, qz, obst, out) {
    const c = CombatConfig.chargob;
    out.x = qx;
    out.z = qz;

    const dx = qx - px;
    const dz = qz - pz;
    const len = Math.sqrt(dx * dx + dz * dz);
    if (len < 0.5) return out;
    const ux = dx / len;
    const uz = dz / len;
    const nx = -uz;
    const nz = ux;
    const skipSq = c.endSkip * c.endSkip;

    let best = null;
    let bestT = Infinity;
    let bestLat = 0;
    for (let i = 0; i < obst.length; i++) {
      const o = obst[i];
      const ox = o.pos.x - px;
      const oz = o.pos.z - pz;
      const t = ox * ux + oz * uz;
      if (t < 0.2 || t > len) continue;
      const lat = ox * nx + oz * nz;
      if (lat > c.avoidRadius || lat < -c.avoidRadius) continue;
      const ex = o.pos.x - qx;
      const ez = o.pos.z - qz;
      if (ex * ex + ez * ez < skipSq) continue;
      if (t < bestT) { bestT = t; best = o; bestLat = lat; }
    }
    if (best === null) return out;

    const side = bestLat >= 0 ? -1 : 1;
    out.x = best.pos.x + nx * side * c.avoidClear;
    out.z = best.pos.z + nz * side * c.avoidClear;
    return out;
  },

  // Cosmetic hit of a handler on a beast: an 'attack' event now and then, no damage.
  hit(h, b, combat, reach = CombatConfig.chargob.hitReach) {
    const c = CombatConfig.chargob;
    if (h.herdHitCd > 0) {
      h.herdHitCd--;
      return;
    }
    if (!combat) return;
    const dx = b.pos.x - h.pos.x;
    const dz = b.pos.z - h.pos.z;
    if (dx * dx + dz * dz <= reach * reach) {
      combat.events.push({ type: 'attack', attackerId: h.id, defenderId: b.id });
      h.herdHitCd = c.hitMinTicks + Math.floor(rand() * (c.hitMaxTicks - c.hitMinTicks));
    }
  }
};
