// AI use of the dwarven shield-root button (RootSystem.js / Unit.setRootActive).
// Any one of three triggers is enough to brace a rootable unit's front rank:
// cavalry bearing down from the front, a mass-attack enemy (areaStrike,
// e.g. trolls) nearby, or the enemy we're already fighting outweighing us.
// Stands down the moment none of them hold any more, so the unit is free to
// march again.
import { AIConfig } from '../config/AIConfig.js';
import { isCavalry } from '../config/UnitClasses.js';
import { unitTypeOf } from './behaviorUtils.js';
import { UnitPower } from '../sim/UnitPower.js';

const W = AIConfig.root;

function cavalryThreatFromFront(unit, enemyUnits) {
  const center = unit.getCenter();
  const facing = unit.formationFacing;
  const fx = Math.sin(facing);
  const fz = Math.cos(facing);
  for (const enemy of enemyUnits) {
    if (enemy.isDefeated()) continue;
    const type = unitTypeOf(enemy);
    if (!type || !isCavalry(type)) continue;
    const c = enemy.getCenter();
    const dx = c.x - center.x;
    const dz = c.z - center.z;
    const d = Math.hypot(dx, dz);
    if (d > W.cavalryAlertRadius || d < 0.01) continue;
    if ((dx * fx + dz * fz) / d >= W.cavalryFrontCos) return true;
  }
  return false;
}

function massAttackThreatNearby(unit, enemyUnits) {
  const center = unit.getCenter();
  for (const enemy of enemyUnits) {
    if (enemy.isDefeated()) continue;
    if (!enemy.getAliveSoldiers().some(s => s.unitTypeDef.areaStrike)) continue;
    const c = enemy.getCenter();
    if (Math.hypot(c.x - center.x, c.z - center.z) <= W.massAttackAlertRadius) return true;
  }
  return false;
}

// Nearest enemy unit within engagedRadius, treated as "whoever we're
// fighting" — only consulted while this unit actually has men in melee.
function nearestCloseEnemy(unit, enemyUnits) {
  if (!unit.getAliveSoldiers().some(s => s.isInMelee())) return null;
  const center = unit.getCenter();
  let best = null;
  let bestD = Infinity;
  for (const enemy of enemyUnits) {
    if (enemy.isDefeated()) continue;
    const c = enemy.getCenter();
    const d = Math.hypot(c.x - center.x, c.z - center.z);
    if (d < bestD) { bestD = d; best = enemy; }
  }
  return bestD <= W.engagedRadius ? best : null;
}

function outmatchedByEngagedEnemy(unit, enemyUnits) {
  const enemy = nearestCloseEnemy(unit, enemyUnits);
  if (!enemy) return false;
  const mine = UnitPower.compute(unit).total;
  const theirs = UnitPower.compute(enemy).total;
  return mine > 0 && theirs > mine * W.strongerEnemyRatio;
}

export const RootDirector = {
  update(teamUnits, enemyUnits) {
    for (const unit of teamUnits) {
      if (!unit.canRoot || !unit.canRoot() || unit.isDefeated() || unit.leavingBattle) continue;
      const wantRoot = cavalryThreatFromFront(unit, enemyUnits)
        || massAttackThreatNearby(unit, enemyUnits)
        || outmatchedByEngagedEnemy(unit, enemyUnits);
      if (wantRoot !== unit.rootIntent) unit.setRootActive(wantRoot);
    }
  }
};
