import { CombatConfig } from '../config/CombatConfig.js';
import { ChargobBody } from './ChargobBody.js';

// Small helpers of the handler side of the chargob herd. Decisions live in
// ChargobUnitAI; goading is ChargobPoke.
//
// Handlers claimed this tick (poke jobs, crescent, fetchers) are listed in
// unit._busyHandlers (see begin()).
//
// A working handler walks to a spot with walkTo(): MovementSystem follows
// soldier.herdWalk while herdWalkSet is true, so formationSlot is never
// overwritten.
//
// tug() decides the gait: RUN while far from the work spot, WALK once there.

const _contactBuf = [];
const _obstIdle = [];
const _wpIdle = { x: 0, z: 0 };

function usable(s) {
  if (!s || !s.isAlive()) return false;
  const st = s.state;
  return st !== 'routing' && st !== 'shattered' && st !== 'knockedDown' && st !== 'engaged';
}

export const ChargobHandlers = {
  usable,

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

  walkTo(h, x, z) {
    if (!h.herdWalk) h.herdWalk = { x: 0, z: 0 };
    h.herdWalk.x = x;
    h.herdWalk.z = z;
    h.herdWalkSet = true;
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

  // True when a handler is in melee or an enemy stands within
  // meleeContactReach of one. The handlers then fight (unit.chargobHold off).
  inContact(unit, grid) {
    const reach = CombatConfig.chargob.meleeContactReach;
    const r2 = reach * reach;
    const soldiers = unit.soldiers;

    for (let i = 0; i < soldiers.length; i++) {
      const s = soldiers[i];
      if (s.isAlive() && s.state === 'engaged') return true;
    }

    const cells = Math.ceil(reach / grid.cellSize) + 1;
    for (let i = 0; i < soldiers.length; i++) {
      const s = soldiers[i];
      if (!s.isAlive()) continue;
      const st = s.state;
      if (st === 'routing' || st === 'shattered' || st === 'knockedDown') continue;
      const near = grid.queryNearbyIntoExcludingTeam(_contactBuf, s.pos.x, s.pos.z, cells, s.teamId);
      for (let k = 0; k < near.length; k++) {
        const o = near[k];
        if (!o.isAlive()) continue;
        const dx = o.pos.x - s.pos.x;
        const dz = o.pos.z - s.pos.z;
        if (dx * dx + dz * dz <= r2) return true;
      }
    }
    return false;
  },

  // Handlers that do no beast work walk to their formation slot AROUND the
  // beasts instead of through them. Not while the handlers fight.
  routeIdle(unit) {
    if (!unit.chargobHold) return;
    ChargobHandlers.obstacles(unit, _obstIdle);
    if (_obstIdle.length === 0) return;
    const soldiers = unit.soldiers;
    for (let i = 0; i < soldiers.length; i++) {
      const s = soldiers[i];
      if (!usable(s) || s.herdWalkSet === true) continue;
      const q = s.formationSlot;
      ChargobHandlers.steer(s.pos.x, s.pos.z, q.x, q.z, _obstIdle, _wpIdle);
      if (_wpIdle.x !== q.x || _wpIdle.z !== q.z) ChargobHandlers.walkTo(s, _wpIdle.x, _wpIdle.z);
    }
  },

  // Living beasts of the unit, the things handlers walk round.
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
  hit(h, b, combat) {
    const c = CombatConfig.chargob;
    if (h.herdHitCd > 0) {
      h.herdHitCd--;
      return;
    }
    if (!combat) return;
    const dx = b.pos.x - h.pos.x;
    const dz = b.pos.z - h.pos.z;
    if (dx * dx + dz * dz <= c.hitReach * c.hitReach) {
      combat.events.push({ type: 'attack', attackerId: h.id, defenderId: b.id });
      h.herdHitCd = c.hitMinTicks + Math.floor(Math.random() * (c.hitMaxTicks - c.hitMinTicks));
    }
  }
};