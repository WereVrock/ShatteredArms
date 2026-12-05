import { isRanged } from '../config/UnitClasses.js';
import { RunDirector } from './RunDirector.js';

// Water and rock ridges between an attacking unit and the enemy. Line slots and
// flank spots are worked out as if the ground were open; across a barrier they
// fall in the water or on the near bank and the unit never gets over. While a
// barrier is in the way, an advance becomes an attack order on the nearest
// enemy, which the march pathfinder leads over the bridge or round the ridge.
// Normal orders take over again once the way is open.

const MAX_ENEMY_DIST = 90;
const SAMPLE_STEP = 1.5;
const NEAR_BARRIER = 5;     // a crossing unit stays on it until this clear
const RETREAT_SLACK = 3;    // a goal this much farther from the enemy is a retreat

const _crossing = new WeakMap(); // unit -> enemy unit being marched at

function barrierBetween(terrain, a, b) {
  const len = Math.hypot(b.x - a.x, b.z - a.z);
  const n = Math.ceil(len / SAMPLE_STEP);
  for (let i = 1; i < n; i++) {
    const f = i / n;
    if (terrain.isBlocked(a.x + (b.x - a.x) * f, a.z + (b.z - a.z) * f)) return true;
  }
  return false;
}

function barrierNear(terrain, p) {
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2;
    if (terrain.isBlocked(p.x + Math.cos(a) * NEAR_BARRIER, p.z + Math.sin(a) * NEAR_BARRIER)) return true;
  }
  return false;
}

function nearestEnemy(from, enemyUnits) {
  let best = null, bestD = MAX_ENEMY_DIST;
  for (const e of enemyUnits) {
    if (e.isDefeated() || !e.soldiers.some(s => s.isAlive() && !s.isRouting)) continue;
    const c = e.getCenter();
    const d = Math.hypot(c.x - from.x, c.z - from.z);
    if (d < bestD) { bestD = d; best = e; }
  }
  return best;
}

export const CrossingAdvance = {
  // True when the move order to (x, z) was replaced by a march at the enemy.
  apply(unit, intent, x, z, enemyUnits, terrain, cycleCtx) {
    const typeDef = unit.soldiers[0]?.unitTypeDef;
    // Shooters can fire across water; an attack order on a hound unit only
    // sends the pack, so its handlers would never cross.
    if (!typeDef || isRanged(typeDef) || unit.companions.some(h => h.isAlive())) return false;

    const from = unit.getCenter();
    const current = _crossing.get(unit);
    const target = current && !current.isDefeated() && unit.focusTargetUnitId === current.id
      ? current
      : nearestEnemy(from, enemyUnits);
    if (!target) return false;

    const to = target.getCenter();
    const retreating =
      Math.hypot(x - to.x, z - to.z) > Math.hypot(from.x - to.x, from.z - to.z) + RETREAT_SLACK;
    const blocked = barrierBetween(terrain, from, to) ||
      (current === target && barrierNear(terrain, from));
    if (retreating || !blocked) {
      _crossing.delete(unit);
      return false;
    }

    _crossing.set(unit, target);
    unit.issueAttackOrder(target);
    unit.setRunEnabled(RunDirector.forMove(unit, intent, to.x, to.z, cycleCtx));
    intent.lastIssuedX = null;
    return true;
  }
};
