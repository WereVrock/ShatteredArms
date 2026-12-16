// ===== FeralAI.js =====
// The "feral" tier: no line, no tactics, no strategy. Every unit walks at its
// nearest enemy.
//   - Ranged unit: attack order on the nearest enemy; the unit marches to its
//     own standoff and shoots once in range. It runs only while far outside
//     its range.
//   - Everything else: walks until the nearest enemy is inside a human
//     archer's range (CombatConfig.rangedRange), then RUNS at it.
//   - Any unit of the team losing men / health ("under attack") doubles that
//     run range for the whole team. The doubling ends feralHysteresisSeconds
//     after the last loss (hysteresis, so it does not flicker).
// Drop-in for TeamAI inside BattleAI: same tick() / terrain / onVolleyFired /
// teamId surface, nothing else of TeamAI is used by outside code for it.
import { CombatConfig } from '../config/CombatConfig.js';
import { getTierConfig } from '../config/AITierConfig.js';
import { isRanged, getRangedRange } from '../config/UnitClasses.js';
import { Gait } from '../sim/Gait.js';
import { unitTypeOf } from './behaviorUtils.js';

// A rival target must be this much closer (fraction of current distance) to
// replace the current one: stops a unit flipping between two equal enemies.
const SWITCH_FACTOR = 0.75;

function isRouting(unit) {
  const alive = unit.getAliveSoldiers();
  if (alive.length === 0) return true;
  let r = 0;
  for (const s of alive) if (s.isRouting) r++;
  return r / alive.length >= 0.5;
}

function totalHp(unit) {
  let sum = 0;
  const soldiers = unit.soldiers;
  for (let i = 0; i < soldiers.length; i++) {
    const s = soldiers[i];
    if (s.isAlive()) sum += s.hp;
  }
  return sum;
}

export class FeralAI {
  constructor(teamId, teamUnits, allUnits, tierName) {
    this.teamId = teamId;
    this.allUnits = allUnits;
    this.tierName = tierName || 'feral';
    this.tierCfg = getTierConfig(this.tierName);
    this.tickCounter = 0;
    this.terrain = null;
    // Kept so debug / auto-battle code that pokes TeamAI fields does not crash.
    this.intents = new Map();
    this.assessment = null;
    this._stance = null;
    this._lastHp = new Map();        // unitId -> total hp at the last cycle
    this._alertUntilTick = -1;       // team under attack until this tick
    this._targetOf = new Map();      // unitId -> enemy unit id (sticky)
  }

  // True while the doubled run range applies.
  get alerted() {
    return this.tickCounter <= this._alertUntilTick;
  }

  onVolleyFired() { /* feral never queues orders */ }

  tick() {
    this.tickCounter++;
    const interval = this.tierCfg.decisionIntervalTicks || 15;
    if (this.tickCounter % interval !== 0) return;
    this._decide();
  }

  _decide() {
    const mine = [];
    const enemies = [];
    for (const u of this.allUnits) {
      if (u.isDefeated()) continue;
      if (u.teamId === this.teamId) mine.push(u);
      else enemies.push(u);
    }
    this._updateAlert(mine);
    if (enemies.length === 0) return;

    const base = CombatConfig.rangedRange;
    const mult = this.alerted ? (this.tierCfg.feralAlertRangeMult || 2) : 1;
    const runRange = base * mult;

    for (const unit of mine) {
      if (unit.leavingBattle || unit.rootIntent) continue;
      const target = this._pickTarget(unit, enemies);
      if (!target) continue;
      const dist = this._distance(unit, target);
      const type = unitTypeOf(unit);

      let run;
      if (type && isRanged(type)) {
        // Shoots from its own standoff; only hurries while out of range.
        run = dist > getRangedRange(type);
      } else {
        run = dist <= runRange;
      }
      unit.issueAttackOrder(target);
      unit.setRunEnabled(run && Gait.unitCanRun(unit));
    }
  }

  // Marks the team under attack when any unit lost health or men since the
  // last cycle (healing / regeneration does not count).
  _updateAlert(mine) {
    const hold = Math.round(
      (this.tierCfg.feralHysteresisSeconds ?? 15) * CombatConfig.tickRateHz
    );
    for (const u of mine) {
      const hp = totalHp(u);
      const prev = this._lastHp.get(u.id);
      if (prev !== undefined && hp < prev) this._alertUntilTick = this.tickCounter + hold;
      this._lastHp.set(u.id, hp);
    }
  }

  _distance(a, b) {
    const ca = a.getCenter();
    const cb = b.getCenter();
    return Math.hypot(cb.x - ca.x, cb.z - ca.z);
  }

  // Nearest living, not-routing enemy (a routing one only if nothing else is
  // left). Sticky: the current target stays unless a rival is clearly closer.
  _pickTarget(unit, enemies) {
    let best = null;
    let bestD = Infinity;
    let bestRoutingOnly = null;
    let bestRoutingD = Infinity;
    let current = null;
    let currentD = Infinity;
    const curId = this._targetOf.get(unit.id);
    for (const e of enemies) {
      const d = this._distance(unit, e);
      if (e.id === curId && !isRouting(e)) { current = e; currentD = d; }
      if (isRouting(e)) {
        if (d < bestRoutingD) { bestRoutingD = d; bestRoutingOnly = e; }
      } else if (d < bestD) {
        bestD = d; best = e;
      }
    }
    let pick = best || bestRoutingOnly;
    if (current && best && best.id !== current.id && bestD >= currentD * SWITCH_FACTOR) {
      pick = current;
    }
    if (pick) this._targetOf.set(unit.id, pick.id);
    return pick;
  }
}
