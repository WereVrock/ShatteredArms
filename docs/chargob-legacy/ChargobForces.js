import { CombatConfig } from '../config/CombatConfig.js';
import { ChargobHandlers } from './ChargobHandlers.js';
import { ChargobPanic } from './ChargobPanic.js';
import { ChargobTurn } from './ChargobTurn.js';
import { ChargobBody } from './ChargobBody.js';

// What moves a beast of the herd. A beast never walks on its own will; every
// tick its velocity is the sum of
//
//   handler push   assigned handlers (soldier.herdAnchorId set) within pushRange
//                  push every beast that has to go somewhere (herdNeed) and
//                  whose way they help: direction away from the handler.
//                  Strength pushForce * (2 - 2^(1-n)) for n handlers
//                  (1, 1.5, 1.75, ...). Panic does NOT weaken it.
//   handler pull   an assigned handler within pullRange of a beast marked
//                  herdPullWanted pulls it towards itself, pullForceMult times
//                  as strong as a push. While pulled, enemy push and the walk
//                  home are ignored: a pull always works.
//   enemy push     enemies within enemyPushRadius push away, scaled by the
//                  panic resistance (0 up to panic 20).
//   walk home      towards the unit's random home direction, scaled by the
//                  panic resistance. A beast the handlers have abandoned
//                  (beastOrphaned: no handler within abandonRange) walks home
//                  at full strength whatever its panic.
//   wander         nothing else moves it: every ~30 s a short 3-4 m walk.
//
// A calm beast that is fighting an enemy (fightsHere) is not moved at all: it
// stands and fights.
//
// The result is stored in beast.herdVx / herdVz (world units per second) and
// applied by apply() after FacingSystem (ChargobSystem.afterFacing).
//
// A BEAST NEVER WALKS SIDEWAYS OR BACKWARDS: apply() first turns the beast
// towards the direction of its velocity (ChargobTurn, rate-limited) and moves
// it only ALONG ITS FACING. While the facing is still more than walkAlignDeg
// (default 35) away from the wanted direction the beast turns on the spot.
//
// herdResist (enemy push + walk home) is read by ChargobHandlerAI to decide
// how many handlers a beast needs.

const _buf = [];
const DEG = Math.PI / 180;

// Old diminishing curve: 1, 1.5, 1.75 ... times pushForce. Used by pulls too.
function basePower(n) {
  if (n <= 0) return 0;
  return CombatConfig.chargob.pushForce * (2 - Math.pow(2, 1 - n));
}

// Push of a handler LINE of n handlers: the curve above plus the line's own
// strength (a flat base once at least one handler pushes, plus a share per
// extra handler). Also what ChargobHandlerAI uses to decide how many handlers
// a beast needs.
function pushPower(n) {
  if (n <= 0) return 0;
  const c = CombatConfig.chargob;
  return basePower(n) + (c.linePushBase || 0) + (c.linePushPerHandler || 0) * (n - 1);
}

export const ChargobForces = {
  pushPower,

  pullPower(n) {
    return CombatConfig.chargob.pullForceMult * basePower(n);
  },

  // A calm beast in melee stays where it is and fights. Panicked, strayed and
  // pulled beasts can still be moved out of the fight.
  fightsHere(b) {
    return b.state === 'engaged'
      && !b.beastStray
      && ChargobPanic.effective(b) <= CombatConfig.chargob.panicFleeStart;
  },

  // Per tick for every beast of `line`.
  update(unit, line, grid) {
    for (let i = 0; i < line.length; i++) ChargobForces._compute(unit, line[i], grid);
    ChargobForces._carry(line);
  },

  // Beasts inside the herd get no handler (handlers push from outside only).
  // They move with the nearest driven beast within chainRadius: same velocity,
  // so the herd moves as one block. Repeated a few times so it spreads row by
  // row from the pushed beasts inwards.
  _carry(line) {
    const c = CombatConfig.chargob;
    const r2 = c.chainRadius * c.chainRadius;
    for (let pass = 0; pass < 4; pass++) {
      let changed = false;
      for (let i = 0; i < line.length; i++) {
        const b = line[i];
        if (b.herdHandled || !(b.herdNeed || b.beastStray)) continue;
        if (ChargobForces.fightsHere(b)) continue;
        let best = null;
        let bestD = r2;
        for (let j = 0; j < line.length; j++) {
          const o = line[j];
          if (o === b || !o.herdHandled) continue;
          if (o.herdVx === 0 && o.herdVz === 0) continue;
          const dx = o.pos.x - b.pos.x;
          const dz = o.pos.z - b.pos.z;
          const d2 = dx * dx + dz * dz;
          if (d2 < bestD) { bestD = d2; best = o; }
        }
        if (!best) continue;
        b.herdVx = best.herdVx;
        b.herdVz = best.herdVz;
        b.herdHandled = true;
        changed = true;
      }
      if (!changed) break;
    }
  },

  _compute(unit, b, grid) {
    const c = CombatConfig.chargob;
    const dt = 1 / CombatConfig.tickRateHz;

    b.herdHandled = false;
    if (ChargobForces.fightsHere(b)) {
      b.herdVx = 0;
      b.herdVz = 0;
      b.herdResist = 0;
      return;
    }

    const pe = ChargobPanic.effective(b);
    const s = ChargobPanic.resistance(pe);

    // --- enemy push ---
    let ex = 0;
    let ez = 0;
    let sumW = 0;
    if (s > 0) {
      const radius = c.enemyPushRadius;
      const cells = Math.ceil(radius / grid.cellSize) + 1;
      const near = grid.queryNearbyIntoExcludingTeam(_buf, b.pos.x, b.pos.z, cells, b.teamId);
      for (let i = 0; i < near.length; i++) {
        const o = near[i];
        if (!o.isAlive()) continue;
        const dx = b.pos.x - o.pos.x;
        const dz = b.pos.z - o.pos.z;
        const d = Math.sqrt(dx * dx + dz * dz);
        if (d >= radius || d < 0.01) continue;
        const w = 1 - d / radius;
        ex += dx / d * w;
        ez += dz / d * w;
        sumW += w;
      }
    }
    let eMag = 0;
    const eLen = Math.sqrt(ex * ex + ez * ez);
    if (sumW > 0 && eLen > 1e-6) {
      eMag = c.enemyPushForce * s * Math.min(c.enemyPushCap, sumW);
      ex = ex / eLen * eMag;
      ez = ez / eLen * eMag;
    } else {
      ex = 0;
      ez = 0;
    }

    // --- walk home (full strength once the handlers abandoned the beast) ---
    const ha = typeof unit._beastHomeAngle === 'number' ? unit._beastHomeAngle : 0;
    const hMag = c.homeForce * (b.beastOrphaned ? 1 : s);
    const hx = Math.sin(ha) * hMag;
    const hz = Math.cos(ha) * hMag;
    b.herdResist = eMag + hMag;

    // --- handlers ---
    // Handlers stand at least a body length away (ChargobBody.standDistance),
    // so the ranges grow by the same amount.
    const bonus = ChargobBody.rangeBonus(c);
    const pr = c.pushRange + bonus;
    const pl = c.pullRange + bonus;
    const pr2 = pr * pr;
    const pl2 = pl * pl;
    const gdx = b.herdTx - b.pos.x;
    const gdz = b.herdTz - b.pos.z;
    const gl = Math.sqrt(gdx * gdx + gdz * gdz);
    const gx = gl > 0.01 ? gdx / gl : 0;
    const gz = gl > 0.01 ? gdz / gl : 0;
    const wantsMove = b.herdNeed || b.beastStray;

    let pushN = 0;
    let pushX = 0;
    let pushZ = 0;
    let pullN = 0;
    let pullX = 0;
    let pullZ = 0;
    const soldiers = unit.soldiers;
    for (let i = 0; i < soldiers.length; i++) {
      const h = soldiers[i];
      if (h.herdAnchorId === null || !ChargobHandlers.usable(h)) continue;
      const dx = b.pos.x - h.pos.x;
      const dz = b.pos.z - h.pos.z;
      const d2 = dx * dx + dz * dz;
      if (d2 > pr2) continue;
      const d = Math.sqrt(d2);

      if (b.herdPullWanted && d2 <= pl2) {
        pullN++;
        if (d > 0.01) {
          pullX -= dx / d;
          pullZ -= dz / d;
        }
        continue;
      }
      if (!wantsMove || d < 0.01) continue;
      const ux = dx / d;
      const uz = dz / d;
      if (gl > 0.01 && (ux * gx + uz * gz) < (b.herdMode === 'side' ? -0.2 : 0.2)) continue;
      pushN++;
      pushX += ux;
      pushZ += uz;
    }

    b.herdHandled = pushN > 0 || pullN > 0;

    // A pulled beast ignores push that opposes the pull direction.
    if (pullN > 0 && pushN > 0) {
      const pll = Math.sqrt(pullX * pullX + pullZ * pullZ);
      if (pll > 1e-6 && (pushX * pullX + pushZ * pullZ) / pll < 0) pushN = 0;
    }

    let vx = 0;
    let vz = 0;
    if (pushN > 0) {
      const len = Math.sqrt(pushX * pushX + pushZ * pushZ);
      if (len > 1e-6) {
        const m = pushPower(pushN);
        vx += pushX / len * m;
        vz += pushZ / len * m;
      }
    }
    if (pullN > 0) {
      const len = Math.sqrt(pullX * pullX + pullZ * pullZ);
      if (len > 1e-6) {
        const m = ChargobForces.pullPower(pullN);
        vx += pullX / len * m;
        vz += pullZ / len * m;
      }
    } else {
      vx += ex + hx;
      vz += ez + hz;
    }

    // --- wander: only when nothing moves the beast ---
    let mag = Math.sqrt(vx * vx + vz * vz);
    const base = b.surfaceMoveSpeed * CombatConfig.movement.globalSpeedScale * c.driveSpeedFrac;
    const idle = mag < 0.05 && pushN === 0 && pullN === 0
      && b.state !== 'engaged' && b.targetId === null && b.airborneTicksLeft <= 0;
    if (idle) {
      if (b.wanderLeft > 0) {
        vx = b.wanderDirX * c.wanderSpeedFrac;
        vz = b.wanderDirZ * c.wanderSpeedFrac;
        mag = c.wanderSpeedFrac;
        b.wanderLeft -= base * c.wanderSpeedFrac * dt;
      } else {
        b.wanderTicks--;
        if (b.wanderTicks <= 0) {
          const a = Math.random() * Math.PI * 2;
          b.wanderDirX = Math.sin(a);
          b.wanderDirZ = Math.cos(a);
          b.wanderLeft = c.wanderMinDist + Math.random() * (c.wanderMaxDist - c.wanderMinDist);
          b.wanderTicks = Math.round(c.wanderIntervalTicks * (0.7 + Math.random() * 0.6));
        }
      }
    } else {
      b.wanderLeft = 0;
    }

    if (mag < 0.01) {
      b.herdVx = 0;
      b.herdVz = 0;
      return;
    }
    // A beast that is only pushed must not outrun the walking handlers: they
    // would drop out of pushRange and the push would stutter.
    const cap = pullN > 0
      ? c.maxDriveFrac
      : Math.min(c.maxDriveFrac, typeof c.maxPushDriveFrac === 'number' ? c.maxPushDriveFrac : c.maxDriveFrac);
    const speed = base * Math.min(cap, mag);
    b.herdVx = vx / mag * speed;
    b.herdVz = vz / mag * speed;
  },

  // After FacingSystem: turns the beasts towards their way (rate-limited) and
  // moves them ALONG THEIR FACING by the speed of this tick. A beast that
  // does not yet look the right way turns on the spot.
  apply(unit) {
    const c = CombatConfig.chargob;
    const dt = 1 / CombatConfig.tickRateHz;
    const align = (typeof c.walkAlignDeg === 'number' ? c.walkAlignDeg : 35) * DEG;
    const companions = unit.companions;
    for (let i = 0; i < companions.length; i++) {
      const b = companions[i];
      if (!b.isAlive() || b.chargeActive || b.beastDetached) continue;
      const vx = b.herdVx;
      const vz = b.herdVz;
      if (vx === 0 && vz === 0) continue;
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

      // Turn first, walk only along the facing.
      const rest = ChargobTurn.turn(b, Math.atan2(vx, vz), c.beastTurnRate);
      b.beastKeepFacing = b.facing;
      if (rest > align) {
        b.currentSpeed = 0;
        continue;
      }

      const speed = Math.sqrt(vx * vx + vz * vz) * Math.cos(rest);
      const step = speed * dt;
      b.pos.x += Math.sin(b.facing) * step;
      b.pos.z += Math.cos(b.facing) * step;
      b.movedThisTick = true;
      b.currentSpeed = speed;
    }
  }
};