import { isRanged, isSpearmen } from '../config/UnitClasses.js';
import { isLiveHerd } from './SpecialUnitTactics.js';

// Packs pick exposed shooters first, then spearmen pinned in melee. No angle
// test: the hounds find their own way round the enemy once sent.
const SEND_RANGE = 26;
const COVER_RANGE = 8;

function packCenter(pack) {
  const sum = pack.reduce((p, h) => ({ x: p.x + h.pos.x, z: p.z + h.pos.z }), { x: 0, z: 0 });
  return { x: sum.x / pack.length, z: sum.z / pack.length };
}

function exposedShooter(enemy, enemyUnits) {
  const center = enemy.getCenter();
  return !enemyUnits.some(other => other !== enemy && !other.isDefeated() &&
    other.getAliveSoldiers().some(s => !s.isRouting && !isRanged(s.unitTypeDef) && !s.isInMelee() &&
      Math.hypot(s.pos.x - center.x, s.pos.z - center.z) < COVER_RANGE));
}

function victimPriority(enemy, enemyUnits) {
  const alive = enemy.getAliveSoldiers();
  const type = alive[0]?.unitTypeDef;
  if (!type || alive.every(s => s.isRouting)) return null;
  // A chargob herd: the pack runs round the beasts for the handlers (no part = handlers).
  if (isLiveHerd(enemy)) return 0;
  if (isRanged(type) && exposedShooter(enemy, enemyUnits)) return 0;
  if (!isSpearmen(type)) return null;
  return alive.some(s => !s.isRouting && s.isInMelee()) ? 1 : null;
}

export const HoundDirector = {
  update(teamUnits, enemyUnits) {
    for (const unit of teamUnits) {
      if (unit.companions.length === 0 || unit.companionKind === 'chargob' || unit.companionKind === 'horse') continue;
      if (unit.isDefeated() || unit.leavingBattle) continue;
      const pack = unit.companions.filter(h => h.isAlive() && h.houndMode !== 'rogue');
      if (!pack.length) continue;
      const from = packCenter(pack);
      const out = pack.filter(h => h.houndMode === 'attacking');
      if (out.length) {
        const target = enemyUnits.find(e => e.id === out[0].houndTargetUnitId);
        // Do not pull dogs out of a fight merely because their positions changed.
        if (target && !target.isDefeated() && !out.some(h => h.isInMelee()) &&
            victimPriority(target, enemyUnits) === null) unit.recallHounds();
        continue;
      }
      let best = null, bestPriority = Infinity, bestDistance = Infinity;
      for (const enemy of enemyUnits) {
        if (enemy.isDefeated()) continue;
        const center = enemy.getCenter();
        const distance = Math.hypot(center.x - from.x, center.z - from.z);
        if (distance > SEND_RANGE) continue;
        const priority = victimPriority(enemy, enemyUnits);
        if (priority !== null && (priority < bestPriority || (priority === bestPriority && distance < bestDistance))) {
          best = enemy;
          bestPriority = priority;
          bestDistance = distance;
        }
      }
      if (best) unit.sendHounds(best.id);
    }
  }
};
