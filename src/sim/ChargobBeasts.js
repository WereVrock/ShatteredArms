import { CombatConfig } from '../config/CombatConfig.js';
import { ChargobHerdConfig as H } from '../config/ChargobHerdConfig.js';
import { ChargobPack } from './ChargobPack.js';
import { ChargobFear } from './ChargobFear.js';
import { ChargobTurn } from './ChargobTurn.js';
import { ChargobAvoid } from './ChargobAvoid.js';
import { rand } from './Rng.js';

// Movement of the beasts of a herd. A beast never walks on its own will: its
// velocity (beast.herdVelX / Z, px/s, kept between ticks) is driven by
// cohesion, separation, handler push, pushback, jitter and fear.
//
// step()        per tick, new velocities
// apply()       after FacingSystem: a beast never moves sideways, it turns to
//               its velocity (rate-limited) and walks along its facing
// afterFacing() after apply(): standing beasts keep their facing
// scuffle()     show only

const DEG = Math.PI / 180;
const _fear = { x: 0, z: 0 };

function stop(b) {
  b.herdVelX = 0;
  b.herdVelZ = 0;
  b.herdVx = 0;
  b.herdVz = 0;
}

// Does a beast in melee tear itself loose? Only out of fear, or when the
// order leads away from its opponent.
function breaksOff(herd, b, fearMag, byId) {
  if (fearMag > H.fearBreak) return true;
  // Fighting an intruder among the handlers is not breaking off.
  if (b.beastIntruderId !== null && b.beastIntruderId === b.targetId) return false;
  if (herd.phase !== 'move') return false;
  const t = b.targetId !== null ? byId.get(b.targetId) : null;
  if (!t) return false;
  return (t.pos.x - b.pos.x) * (herd.goalX - b.pos.x)
    + (t.pos.z - b.pos.z) * (herd.goalZ - b.pos.z) < 0;
}

export const ChargobBeasts = {
  stop,

  // Hands the velocity (px/s) to apply() as world units per second.
  command(b, kv) {
    b.herdVx = b.herdVelX * kv;
    b.herdVz = b.herdVelZ * kv;
  },

  // `beasts` = the herd (no strays), `handlers` = handlers able to push.
  step(unit, herd, beasts, handlers, enemies, byId, kv, dt) {
    const S = H.metersPerPx;
    const motion = herd.motion;
    const hx = Math.sin(herd.f);
    const hz = Math.cos(herd.f);
    const drag = Math.exp(-H.beastDrag * dt);

    for (let i = 0; i < beasts.length; i++) {
      const b = beasts[i];
      const px = b.pos.x / S;
      const pz = b.pos.z / S;
      const ox = px - herd.cx / S;
      const oz = pz - herd.cz / S;

      ChargobFear.force(unit, herd, b, enemies, _fear);
      const fearMag = Math.hypot(_fear.x, _fear.z);
      // A walking beast that is not in high panic keeps its lane.
      const intruder = b.beastIntruderId !== null ? byId.get(b.beastIntruderId) : null;
      const hunting = !!intruder && intruder.isAlive();
      const calm = !hunting && herd.walking && herd.phase === 'move'
        && fearMag <= H.panicFear && (unit._chargobShock || 0) < H.panicShock;

      let ax = -ox * H.cohesion;
      let az = -oz * H.cohesion;

      for (let j = 0; j < beasts.length; j++) {
        if (j === i) continue;
        const dx = px - beasts[j].pos.x / S;
        const dz = pz - beasts[j].pos.z / S;
        const d = Math.hypot(dx, dz);
        if (d >= H.sepR || d < 0.01) continue;
        ax += dx / d * (H.sepR - d) * H.sepK;
        az += dz / d * (H.sepR - d) * H.sepK;
      }

      if (motion > 0) {
        let press = 0;
        for (let k = 0; k < handlers.length; k++) {
          const dx = px - handlers[k].pos.x / S;
          const dz = pz - handlers[k].pos.z / S;
          const d = Math.hypot(dx, dz);
          if (d >= H.pushR || d < 0.01) continue;
          // Driving: only a handler behind the beast pushes it.
          if (herd.drive && dx * hx + dz * hz < -H.driveSlack) continue;
          const w = (1 - d / H.pushR) * motion;
          press += w;
          ax += dx / d * w * H.pushForce * H.power;
          az += dz / d * w * H.pushForce * H.power;
        }

        // Pushback: pushed beasts widen the herd. In combat the backward part
        // is dropped, so the herd opens sideways and does not slide back.
        const out = Math.hypot(ox, oz);
        if (!calm && press > 0 && out > 0.01) {
          let bx = ox / out * press * H.pushback * H.panic;
          let bz = oz / out * press * H.pushback * H.panic;
          if (herd.combat) {
            const dot = bx * hx + bz * hz;
            if (dot < 0) {
              bx -= dot * hx;
              bz -= dot * hz;
            }
          }
          ax += bx;
          az += bz;
        }

        if (!calm) {
          ax += (rand() - 0.5) * H.jitter * H.panic * motion;
          az += (rand() - 0.5) * H.jitter * H.panic * motion;
        }
      }

      ax += _fear.x;
      az += _fear.z;
      // An enemy got in among the handlers: go and get him.
      if (hunting) {
        const dx = intruder.pos.x / S - px;
        const dz = intruder.pos.z / S - pz;
        const d = Math.hypot(dx, dz);
        if (d > 0.01) {
          ax += dx / d * H.intruderPull;
          az += dz / d * H.intruderPull;
        }
      }

      if (b.state === 'engaged' && !breaksOff(herd, b, fearMag, byId)) {
        stop(b);
        continue;
      }

      let vx = ((b.herdVelX || 0) + ax * dt) * drag;
      let vz = ((b.herdVelZ || 0) + az * dt) * drag;
      if (calm) {
        let along = vx * hx + vz * hz;
        let sx = vx - along * hx;
        let sz = vz - along * hz;
        const side = Math.hypot(sx, sz);
        if (side > 0.01) {
          const keep = Math.min(Math.exp(-H.calmSideDamp * dt), H.calmSideMax / side);
          sx *= keep;
          sz *= keep;
        }
        // marchRef px/s = the beasts' walk: a calm herd does not trot off.
        along = Math.min(along, H.marchRef);
        vx = along * hx + sx;
        vz = along * hz + sz;
      }
      const v = Math.hypot(vx, vz);
      if (v > H.beastSpeed) {
        vx *= H.beastSpeed / v;
        vz *= H.beastSpeed / v;
      }
      if (motion <= 0 && v < H.beastRest) {
        vx = 0;
        vz = 0;
      }
      b.herdVelX = vx;
      b.herdVelZ = vz;
      if (Math.hypot(vx, vz) >= H.beastStand) ChargobBeasts.command(b, kv);
      else {
        b.herdVx = 0;
        b.herdVz = 0;
      }
    }
  },

  // Slot = own position, so the normal movement leaves the beast alone.
  hold(b) {
    ChargobPack.holdPosition(b);
    b.beastWalking = false;
    b.gaitRunning = false;
  },

  apply(unit) {
    const c = CombatConfig.chargob;
    const dt = 1 / CombatConfig.tickRateHz;
    const align = (c.walkAlignDeg ?? 35) * DEG;
    const companions = unit.companions;
    for (let i = 0; i < companions.length; i++) {
      const b = companions[i];
      if (!b.isAlive() || b.chargeActive || b.beastDetached) continue;
      const vx = b.herdVx;
      const vz = b.herdVz;
      if (!vx && !vz) continue;
      b.herdVx = 0;
      b.herdVz = 0;
      if (b.chargePending) continue;

      const st = b.state;
      if (st === 'staggered' || st === 'knockedDown' || st === 'routing' || st === 'shattered') continue;
      if (b.airborneTicksLeft > 0) continue;
      if (st === 'engaged') {
        b.state = 'marching';
        b.targetId = null;
        b.disengageGraceTicksLeft = CombatConfig.disengage.graceTicks;
      }

      // FacingSystem has just turned the beast to the unit's orders: undo.
      b.facing = b.beastKeepFacing;
      const full = Math.hypot(vx, vz);
      const heading = ChargobAvoid.steer(b, Math.atan2(vx, vz), full);
      const rest = ChargobTurn.turn(b, heading, c.beastTurnRate);
      b.beastKeepFacing = b.facing;
      if (rest > align) {
        b.currentSpeed = 0;
        continue;
      }
      const speed = full * Math.cos(rest);
      b.pos.x += Math.sin(b.facing) * speed * dt;
      b.pos.z += Math.cos(b.facing) * speed * dt;
      b.movedThisTick = true;
      b.currentSpeed = speed;
    }
  },

  afterFacing(unit) {
    const c = CombatConfig.chargob;
    const companions = unit.companions;
    for (let i = 0; i < companions.length; i++) {
      const b = companions[i];
      if (!b.isAlive()) continue;

      if (b.chargeActive) {
        ChargobTurn.turn(b, Math.atan2(b.chargeDirX, b.chargeDirZ), c.chargeTurnRate);
        continue;
      }
      if (b.state === 'routing' || b.state === 'shattered') {
        const fd = b.fleeDirection;
        if (fd && (fd.x !== 0 || fd.z !== 0)) ChargobTurn.turn(b, Math.atan2(fd.x, fd.z), c.beastTurnRate);
        continue;
      }
      if (!ChargobPack.isInLine(b)) continue;

      const v = b.scuffleTicks > 0 ? b.scuffleTarget : null;
      if (v && v.isAlive()) {
        ChargobTurn.turn(b, Math.atan2(v.pos.x - b.pos.x, v.pos.z - b.pos.z), c.beastTurnRate);
        b.beastKeepFacing = b.facing;
        continue;
      }
      const st = b.state;
      if (b.movedThisTick || b.targetId !== null
          || st === 'engaged' || st === 'staggered' || st === 'knockedDown') {
        b.beastKeepFacing = b.facing;
        continue;
      }
      b.facing = b.beastKeepFacing;
      b.desiredFacing = b.beastKeepFacing;
      b.moveFacing = b.beastKeepFacing;
    }
  },

  // A beast near the rearmost beasts now and then snaps at one of them. Only
  // 'attack' events (the swing animation), nobody is hurt.
  scuffle(unit, beasts, combat) {
    if (!combat) return;
    const cfg = CombatConfig.chargob;
    const half = Math.floor(cfg.scuffleSwingTicks / 2);

    for (let i = 0; i < beasts.length; i++) {
      const b = beasts[i];
      if (b.scuffleTicks <= 0) continue;
      b.scuffleTicks--;
      const v = b.scuffleTarget;
      if (!v || !v.isAlive()) {
        b.scuffleTicks = 0;
        b.scuffleTarget = null;
        continue;
      }
      if (b.scuffleTicks === cfg.scuffleSwingTicks - 1 || b.scuffleTicks === half) {
        combat.events.push({ type: 'attack', attackerId: b.id, defenderId: v.id });
      }
      if (b.scuffleTicks === 0) b.scuffleTarget = null;
    }

    unit._scuffleCd = (unit._scuffleCd | 0) - 1;
    if (unit._scuffleCd > 0 || beasts.length < 2) return;
    unit._scuffleCd = cfg.scuffleMinTicks
      + Math.floor(rand() * (cfg.scuffleMaxTicks - cfg.scuffleMinTicks));

    const victim = beasts[Math.floor(rand() * beasts.length)];
    let attacker = null;
    let best = cfg.scuffleReach * cfg.scuffleReach;
    for (let i = 0; i < beasts.length; i++) {
      const o = beasts[i];
      if (o === victim || o.scuffleTicks > 0 || o.targetId !== null) continue;
      if (o.state === 'engaged' || o.state === 'staggered' || o.state === 'knockedDown') continue;
      const dx = o.pos.x - victim.pos.x;
      const dz = o.pos.z - victim.pos.z;
      const d = dx * dx + dz * dz;
      if (d < best) { best = d; attacker = o; }
    }
    if (!attacker) return;
    attacker.scuffleTicks = cfg.scuffleSwingTicks;
    attacker.scuffleTarget = victim;
  }
};
