// Read-only process metrics for the AI arena (docs/ai-experimental-design.md,
// section 3 "M2"). Call `sample(sim, tick)` once per tick from a scenario's
// onTick hook; call `result(sim, tick)` at the end. Never touches the sim.
//
// All metrics are reported for both teams, so a candidate and a reference (or
// a bot) can be compared on the same run.
import { CombatConfig } from '../config/CombatConfig.js';
import { unitTypeOf } from '../ai/behaviorUtils.js';
import { isCavalry, isRanged } from '../config/UnitClasses.js';

const MELEE_FRACTION = 0.2;     // share of living soldiers in melee = "in contact"
const GAP_WINDOW_SEC = 20;      // gaps are watched this long after first contact
const GAP_EVERY_TICKS = 15;

function isFrontUnit(u) {
  const t = unitTypeOf(u);
  return !!t && !isRanged(t) && !isCavalry(t) && !u._herd && !u.chargob;
}

function meleeFraction(u) {
  let alive = 0, engaged = 0;
  for (const s of u.soldiers) {
    if (!s.isAlive()) continue;
    alive++;
    if (s.isInMelee()) engaged++;
  }
  return alive ? engaged / alive : 0;
}

function classOf(u) {
  const t = unitTypeOf(u);
  if (!t) return 'other';
  if (isCavalry(t)) return 'cav';
  if (isRanged(t)) return 'arch';
  return 'inf';
}

function aliveByClass(sim, teamId) {
  const r = { cav: 0, arch: 0, inf: 0, other: 0 };
  for (const u of sim.units) if (u.teamId === teamId) r[classOf(u)] += u.getAliveSoldiers().length;
  return r;
}

function aliveCount(sim, teamId) {
  let n = 0;
  for (const u of sim.units) if (u.teamId === teamId) n += u.getAliveSoldiers().length;
  return n;
}

export class ArenaMetrics {
  constructor(teamIds = ['blue', 'red']) {
    this.teamIds = teamIds;
    this.start = null;               // { teamId: alive soldiers at tick 0 }
    this.firstMelee = {};            // teamId -> { unitId: tick }
    this.firstContactTick = {};      // teamId -> tick any front unit reached contact
    this.gapMax = {};                // teamId -> metres (centre-to-centre of neighbours)
    this.firstEnemyRoutTick = {};    // teamId -> tick the OTHER team first had a router
    for (const t of teamIds) {
      this.firstMelee[t] = {};
      this.firstContactTick[t] = null;
      this.gapMax[t] = 0;
      this.firstEnemyRoutTick[t] = null;
    }
  }

  sample(sim, tick) {
    if (!this.start) {
      this.start = {};
      this.startByClass = {};
      for (const t of this.teamIds) {
        this.start[t] = aliveCount(sim, t);
        this.startByClass[t] = aliveByClass(sim, t);
      }
    }
    const hz = CombatConfig.tickRateHz;
    for (const t of this.teamIds) {
      const other = this.teamIds.find(x => x !== t);
      // Contact timing: first tick a front unit has >= 20% of its men in melee.
      const seen = this.firstMelee[t];
      for (const u of sim.units) {
        if (u.teamId !== t || u.isDefeated() || !isFrontUnit(u)) continue;
        if (seen[u.id] === undefined && meleeFraction(u) >= MELEE_FRACTION) {
          seen[u.id] = tick;
          if (this.firstContactTick[t] === null) this.firstContactTick[t] = tick;
        }
      }
      // Gap watch: neighbouring front units' centre distance along the line.
      const t0 = this.firstContactTick[t];
      if (t0 !== null && tick - t0 <= GAP_WINDOW_SEC * hz && tick % GAP_EVERY_TICKS === 0) {
        const g = this._maxGap(sim, t, other);
        if (g > this.gapMax[t]) this.gapMax[t] = g;
      }
      // First router of the other team (a quick local kill starts rout chains).
      if (this.firstEnemyRoutTick[t] === null) {
        outer: for (const u of sim.units) {
          if (u.teamId !== other) continue;
          for (const s of u.soldiers) {
            if (s.isAlive() && s.state === 'routing') { this.firstEnemyRoutTick[t] = tick; break outer; }
          }
        }
      }
    }
  }

  _maxGap(sim, teamId, otherId) {
    const mine = sim.units.filter(u => u.teamId === teamId && !u.isDefeated() && isFrontUnit(u));
    if (mine.length < 2) return 0;
    const theirs = sim.units.filter(u => u.teamId === otherId && !u.isDefeated());
    if (!theirs.length) return 0;
    let mx = 0, mz = 0, ex = 0, ez = 0;
    for (const u of mine) { const c = u.getCenter(); mx += c.x; mz += c.z; }
    for (const u of theirs) { const c = u.getCenter(); ex += c.x; ez += c.z; }
    mx /= mine.length; mz /= mine.length; ex /= theirs.length; ez /= theirs.length;
    const fx = ex - mx, fz = ez - mz;
    const len = Math.hypot(fx, fz) || 1;
    // Lateral axis = perpendicular to the line from our centre to theirs.
    const rx = fz / len, rz = -fx / len;
    const lat = mine.map(u => { const c = u.getCenter(); return c.x * rx + c.z * rz; }).sort((a, b) => a - b);
    let gap = 0;
    for (let i = 1; i < lat.length; i++) gap = Math.max(gap, lat[i] - lat[i - 1]);
    return gap;
  }

  // Metrics for one team's view, at the end of a run.
  result(sim, tick, teamId) {
    const hz = CombatConfig.tickRateHz;
    const other = this.teamIds.find(x => x !== teamId);
    const ownDead = Math.max(0, (this.start?.[teamId] ?? 0) - aliveCount(sim, teamId));
    const theirDead = Math.max(0, (this.start?.[other] ?? 0) - aliveCount(sim, other));
    const entries = Object.values(this.firstMelee[teamId]);
    const t0 = this.firstContactTick[teamId];
    // Spread of the first wave: units that make contact within 20 s of the first.
    let spread = 0;
    if (t0 !== null) {
      const wave = entries.filter(x => x - t0 <= GAP_WINDOW_SEC * hz);
      spread = (Math.max(...wave) - t0) / hz;
    }
    // Share of each class lost (dead), own and enemy: which arm decided the game.
    const lost = {};
    for (const [side, id] of [['own', teamId], ['foe', other]]) {
      const a = aliveByClass(sim, id), s0 = this.startByClass?.[id] || {};
      for (const k of ['cav', 'arch', 'inf']) lost[`${side}${k[0].toUpperCase()}${k.slice(1)}Lost`] = s0[k] ? 1 - a[k] / s0[k] : null;
    }
    return {
      ...lost,
      lossRatio: ownDead / (theirDead + 1),
      ownLossFrac: this.start?.[teamId] ? ownDead / this.start[teamId] : 0,
      contactSpreadSec: spread,
      firstContactSec: t0 === null ? null : t0 / hz,
      gapMax: this.gapMax[teamId],
      firstEnemyRoutSec: this.firstEnemyRoutTick[teamId] === null ? null : this.firstEnemyRoutTick[teamId] / hz,
      timeToDecisionSec: tick / hz
    };
  }
}
