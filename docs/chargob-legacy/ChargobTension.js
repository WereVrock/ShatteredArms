import { CombatConfig } from '../config/CombatConfig.js';
import { ChargobHerdConfig as H } from '../config/ChargobHerdConfig.js';
import { ChargobHandlers } from './ChargobHandlers.js';

// Tension (0..100) of every chargob beast (soldier.tension).
//
// Rises with: damage taken, time spent in melee, beasts / handlers dying
// near it, and (as a floor) the handler losses of the unit.
// Falls when the beast is calm (no damage, no melee) for tensionCalmTicks,
// faster with a handler close by.
//
// The higher the tension, the higher the chance per second that the beast
//   - CHARGES (leaves the herd for good, see ChargobCharge), or
//   - RUNS: flees for a while, stops, and becomes a stray (a handler fetches it).
// Every beast has a fixed random bias, so the herd never breaks all at once.

const _events = [];
const _nbuf = [];

function clamp(v, lo, hi) {
  return v < lo ? lo : (v > hi ? hi : v);
}

export const ChargobTension = {
  ensure(b) {
    if (b.tension !== undefined) return b;
    b.tension = 0;
    b.tensionBias = (Math.random() * 2 - 1) * H.tensionBiasRange;
    b.tensionHp = b.hp;
    b.tensionCalm = 0;
    b.tensionSeenDead = false;
    b.runTicks = 0;
    b.runDirX = 0;
    b.runDirZ = 0;
    b.strayOutTicks = 0;
    b.strayTicks = 0;
    return b;
  },

  // Tension as the rolls see it, 0..100.
  effective(b) {
    ChargobTension.ensure(b);
    return clamp(b.tension + b.tensionBias, 0, 100);
  },

  // Per tick. `line` = beasts standing in the herd.
  update(unit, line) {
    const dt = 1 / CombatConfig.tickRateHz;
    _events.length = 0;

    unit._tensionRecentDeaths = Math.max(0, (unit._tensionRecentDeaths || 0) - dt / 3);

    const soldiers = unit.soldiers;
    let dead = 0;
    for (let i = 0; i < soldiers.length; i++) {
      const s = soldiers[i];
      if (s.isAlive()) continue;
      dead++;
      if (s.tensionSeenDead) continue;
      s.tensionSeenDead = true;
      _events.push({
        x: s.pos.x,
        z: s.pos.z,
        amount: H.tensionHandlerDeath,
        r2: H.tensionHandlerDeathRadius * H.tensionHandlerDeathRadius
      });
    }
    const loss = soldiers.length > 0 ? dead / soldiers.length : 0;
    const floor = H.tensionLossFloor * loss;

    const companions = unit.companions;
    for (let i = 0; i < companions.length; i++) {
      const b = companions[i];
      if (b.isAlive() || b.tensionSeenDead || b.beastDetached) continue;
      b.tensionSeenDead = true;
      const recent = unit._tensionRecentDeaths || 0;
      unit._tensionRecentDeaths = recent + 1;
      _events.push({
        x: b.pos.x,
        z: b.pos.z,
        amount: H.tensionBeastDeath / (1 + 0.5 * recent),
        r2: H.tensionBeastDeathRadius * H.tensionBeastDeathRadius
      });
    }

    const nearR2 = H.calmHandlerRadius * H.calmHandlerRadius;
    for (let i = 0; i < line.length; i++) {
      const b = line[i];
      ChargobTension.ensure(b);
      let gain = 0;

      const lost = b.tensionHp - b.hp;
      if (lost > 0) gain += H.tensionDamageScale * lost / Math.max(1, b.maxHp);
      b.tensionHp = b.hp;

      if (b.state === 'engaged' && !(b.runTicks > 0)) gain += H.tensionEngagedPerSec * dt;

      for (let k = 0; k < _events.length; k++) {
        const ev = _events[k];
        const dx = ev.x - b.pos.x;
        const dz = ev.z - b.pos.z;
        if (dx * dx + dz * dz <= ev.r2) gain += ev.amount;
      }

      if (gain > 0) {
        b.tension += gain;
        b.tensionCalm = 0;
      } else {
        b.tensionCalm++;
        if (b.tensionCalm >= H.tensionCalmTicks) {
          let handlerNear = false;
          for (let k = 0; k < soldiers.length; k++) {
            const h = soldiers[k];
            if (!ChargobHandlers.usable(h)) continue;
            const dx = h.pos.x - b.pos.x;
            const dz = h.pos.z - b.pos.z;
            if (dx * dx + dz * dz <= nearR2) { handlerNear = true; break; }
          }
          b.tension -= (handlerNear ? H.tensionDecayHandler : H.tensionDecayCalm) * dt;
        }
      }
      b.tension = clamp(b.tension, floor, 100);
    }
  },

  // Rolled once per tick for a beast that stands in the herd.
  // Returns 'charge', 'run' or null.
  roll(b) {
    ChargobTension.ensure(b);
    if (b.runTicks > 0 || b.beastStray) return null;
    if (b.airborneTicksLeft > 0 || b.state === 'knockedDown') return null;
    const te = ChargobTension.effective(b);
    if (te <= H.actionStart) return null;
    const x = Math.pow((te - H.actionStart) / (100 - H.actionStart), H.actionExp);
    const dt = 1 / CombatConfig.tickRateHz;
    const pc = H.chargeMaxPerSec * x * dt;
    const pr = H.runMaxPerSec * x * dt;
    const r = Math.random();
    if (r < pc) return 'charge';
    if (r < pc + pr) return 'run';
    return null;
  },

  // The beast flees: away from the nearest enemy and from the herd centre.
  startRun(b, unit, grid) {
    ChargobTension.ensure(b);
    const herd = unit._herd;
    let ax = 0;
    let az = 0;
    if (herd) {
      ax = b.pos.x - herd.cx;
      az = b.pos.z - herd.cz;
      const l = Math.sqrt(ax * ax + az * az);
      if (l > 0.5) { ax = ax / l * H.runCenterWeight; az = az / l * H.runCenterWeight; } else { ax = 0; az = 0; }
    }

    const radius = H.runEnemyRadius;
    const cells = Math.ceil(radius / grid.cellSize) + 1;
    const near = grid.queryNearbyIntoExcludingTeam(_nbuf, b.pos.x, b.pos.z, cells, b.teamId);
    let bestD = radius * radius;
    let ex = 0;
    let ez = 0;
    for (let i = 0; i < near.length; i++) {
      const o = near[i];
      if (!o.isAlive()) continue;
      const dx = b.pos.x - o.pos.x;
      const dz = b.pos.z - o.pos.z;
      const d2 = dx * dx + dz * dz;
      if (d2 < 1e-6 || d2 >= bestD) continue;
      bestD = d2;
      const d = Math.sqrt(d2);
      ex = dx / d;
      ez = dz / d;
    }

    let dx = ax + ex;
    let dz = az + ez;
    let len = Math.sqrt(dx * dx + dz * dz);
    if (len < 1e-4) {
      dx = Math.sin(b.facing);
      dz = Math.cos(b.facing);
      len = 1;
    }
    b.runDirX = dx / len;
    b.runDirZ = dz / len;
    b.runTicks = H.runTicksMin + Math.floor(Math.random() * (H.runTicksMax - H.runTicksMin + 1));
    b.beastStray = false;
    b.strayTicks = 0;
  },

  // Counts the runs down. A beast whose run is over stops and becomes a stray.
  advanceRuns(line) {
    for (let i = 0; i < line.length; i++) {
      const b = line[i];
      if (!(b.runTicks > 0)) continue;
      b.runTicks--;
      if (b.runTicks <= 0) {
        b.runTicks = 0;
        b.beastStray = true;
        b.strayTicks = 0;
        b.tension *= H.runRelief;
        b.gaitRunning = false;
        b.herdVx = 0;
        b.herdVz = 0;
      }
    }
  },

  // Numbers for the UI: beasts in the herd, beasts charging, tension average / maximum.
  summary(unit) {
    let beasts = 0;
    let charging = 0;
    let sum = 0;
    let max = 0;
    const companions = unit.companions;
    for (let i = 0; i < companions.length; i++) {
      const b = companions[i];
      if (!b.isAlive()) continue;
      if (b.beastDetached || b.chargeActive) { charging++; continue; }
      if (b.state === 'routing' || b.state === 'shattered') continue;
      beasts++;
      const t = b.tension || 0;
      sum += t;
      if (t > max) max = t;
    }
    return { beasts, charging, avg: beasts > 0 ? sum / beasts : 0, max };
  }
};