import { isRanged, isSpearmen } from '../config/UnitClasses.js';
import { isCrewUnit, isLiveHerd } from './SpecialUnitTactics.js';

// AI use of war hounds: send a leashed pack at a good victim in reach instead
// of waiting for the automatic release at close range. Crossbow crews and
// archers first, then units already pinned in melee or running away; a free
// spear or sword block and a chargob herd are left alone, and a pack sent at one is
// called back.

const SEND_RANGE = 26;
// Distance (world units) each trait is worth when comparing victims.
const RANGED_BONUS = 14;
const CREW_BONUS = 8;
const ENGAGED_BONUS = 8;
const ROUTING_BONUS = 6;

function isBadVictim(enemy) {
  const type = enemy.soldiers[0]?.unitTypeDef;
  const alive = enemy.soldiers.filter(s => s.isAlive());
  if (!type || alive.length === 0) return true;
  if (alive.filter(s => s.isRouting).length * 2 > alive.length) return false;
  if (alive.some(s => s.state === 'engaged')) return false;
  // A free swordsman unit is as bad a victim as a spear block: swords deal x1.5 to hounds.
  return isSpearmen(type) || type.weaponType === 'sword' || isLiveHerd(enemy);
}

function victimScore(from, enemy) {
  if (isBadVictim(enemy)) return null;
  const type = enemy.soldiers[0].unitTypeDef;
  const alive = enemy.soldiers.filter(s => s.isAlive());
  const c = enemy.getCenter();
  const dist = Math.hypot(c.x - from.x, c.z - from.z);
  if (dist > SEND_RANGE) return null;
  const engaged = alive.some(s => s.state === 'engaged');
  const routing = alive.filter(s => s.isRouting).length * 2 > alive.length;
  return dist
    - (isRanged(type) ? RANGED_BONUS : 0)
    - (isCrewUnit(enemy) ? CREW_BONUS : 0)
    - (engaged ? ENGAGED_BONUS : 0)
    - (routing ? ROUTING_BONUS : 0);
}

export const HoundDirector = {
  update(teamUnits, enemyUnits) {
    for (const unit of teamUnits) {
      if (unit.companions.length === 0 || unit.companionKind === 'chargob') continue;
      if (unit.isDefeated() || unit.leavingBattle) continue;
      const pack = unit.companions.filter(h => h.isAlive() && h.houndMode !== 'rogue');
      if (pack.length === 0) continue;
      const out = pack.filter(h => h.houndMode === 'attacking');
      if (out.length > 0) {
        const sentAt = enemyUnits.find(e => e.id === out[0].houndTargetUnitId);
        if (sentAt && !sentAt.isDefeated() && isBadVictim(sentAt)) unit.recallHounds();
        continue;
      }

      const from = unit.getCenter();
      let best = null;
      let bestScore = Infinity;
      for (const enemy of enemyUnits) {
        if (enemy.isDefeated()) continue;
        const score = victimScore(from, enemy);
        if (score !== null && score < bestScore) {
          best = enemy;
          bestScore = score;
        }
      }
      if (best) unit.sendHounds(best.id);
    }
  }
};
