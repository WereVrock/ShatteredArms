// ===== RootSystem.js =====
// Dwarven shield root. While a unit's rootIntent is on (Unit.setRootActive,
// player button or AI), its current front-rank soldier (formationRank 0)
// roots in place, provided its type allows it (UnitTypes canRoot) and its
// shield is still up. Every other system reads soldier.rootActive, which
// this is the only writer of:
//   - Soldier.effectiveMass: x3 (CombatConfig.root.massMult) — holds the
//     line against a charge or a mass-attack hit.
//   - MovementSystem / FacingSystem: skip rooted soldiers outright, so they
//     neither walk nor turn.
//   - CombatResolutionSystem: -50% attack speed, -30% damage taken
//     (CombatConfig.root.attackSpeedMult / damageTakenMult).
//
// Recomputed fresh every tick from formationRank, so succession is free:
// FormationReflow promotes the next soldier to rank 0 when the rooted one
// dies, and that soldier starts rooting the same tick with no extra
// bookkeeping. Likewise a shield breaking (hasShield turning false, or
// shieldHp hitting 0) drops the man out of root on its own — there is no
// separate "root ended" flag to clear.
import { CombatConfig } from '../config/CombatConfig.js';

// Damage multiplier for a planted man (1 when not rooted). The twin-shield
// dwarf takes half of what an ordinary rooted man does.
export function rootDamageTakenMult(soldier) {
  if (!soldier.rootActive) return 1;
  return soldier.unitTypeDef.twinShield
    ? CombatConfig.root.twin.damageTakenMult
    : CombatConfig.root.damageTakenMult;
}

function isFleeing(s) {
  return s.isAlive() && (s.state === 'routing' || s.state === 'shattered');
}

export class RootSystem {
  update(units) {
    for (const unit of units) {
      // A broken or withdrawing unit lets go of its shields for good, or
      // MovementSystem would pin a fleeing man to the spot.
      if (unit.rootIntent && unit.soldiers.some(isFleeing) &&
          unit.soldiers.every(s => !s.isAlive() || isFleeing(s))) {
        unit.rootIntent = false;
      }
      const wanted = unit.rootIntent === true;
      for (const soldier of unit.soldiers) {
        soldier.rootActive = wanted
          && soldier.isAlive()
          && !isFleeing(soldier)
          && soldier.unitTypeDef.canRoot === true
          && soldier.hasShield
          && soldier.shieldHp > 0
          && (soldier.formationRank || 0) === 0;
      }
    }
  }
}
