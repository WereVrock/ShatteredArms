// Cavalry under a move or attack order always tries to ride through the enemy:
// it does not stop to fight ('engaged') on contact, it stays 'marching' and
// strikes in passing (ContactAttackSystem). It only stops to fight when
//   - a braced spear stopped it dead (ChargeImpact / brace coin flip), or
//   - it has been in contact for a while without getting anywhere.
// The brace swerve is left alone: a swerving rider keeps moving.
//
// On an attack order the rider also holds a straight line while it has enemies
// in front and for a short run-out after, instead of turning back at the man it
// just passed; MovementSystem reads rideThroughTicks / rideThroughHeading.
import { CombatConfig } from '../config/CombatConfig.js';
import { ShieldBlockCalculator } from './ShieldBlockCalculator.js';
import { isCavalry, isRanged } from '../config/UnitClasses.js';

export const CavalryRideThrough = {
  // Called once per tick per soldier by TargetingSystem. Returns true when
  // this soldier must not become 'engaged' this tick.
  update(soldier, unit) {
    if (!unit || !isCavalry(soldier.unitTypeDef) || isRanged(soldier.unitTypeDef) ||
        !(unit.hasActiveOrder || unit.focusTargetUnitId)) {
      soldier.rideThroughTicks = 0;
      soldier.rideStuckTicks = 0;
      return false;
    }

    // Stopped dead by a brace: the charge is over, fight where you stand.
    if (soldier.chargeSpeedCapTicks > 0 && soldier.chargeSpeedCapMult === 0) {
      soldier.rideThroughTicks = 0;
      soldier.rideStuckTicks = 0;
      return false;
    }

    const cfg = CombatConfig.charge.rideThrough;

    // A swerve picks its own direction; drop the old line.
    if (soldier.chargeSwerveTicks > 0) {
      soldier.rideThroughTicks = 0;
      soldier.rideStuckTicks = 0;
      return true;
    }

    if (!soldier.contactTargetId) {
      soldier.rideStuckTicks = 0;
      if (soldier.rideThroughTicks > 0) soldier.rideThroughTicks--;
      return true;
    }

    if (soldier.rideThroughTicks <= 0) soldier.rideThroughHeading = soldier.moveFacing;
    soldier.rideThroughTicks = cfg.runOutTicks;

    if (soldier.rideStuckTicks === 0) {
      soldier.rideStuckX = soldier.pos.x;
      soldier.rideStuckZ = soldier.pos.z;
    }
    if (++soldier.rideStuckTicks < cfg.stuckTicks) return true;

    soldier.rideStuckTicks = 0;
    const dx = soldier.pos.x - soldier.rideStuckX;
    const dz = soldier.pos.z - soldier.rideStuckZ;
    if (dx * dx + dz * dz >= cfg.stuckDistance * cfg.stuckDistance) return true;
    soldier.rideThroughTicks = 0;
    return false;
  },

  // The mass `other` has when `rider` shoves into him (CollisionSystem). A
  // riding cavalryman brushes aside enemies who are fleeing or not facing him,
  // the same rule as the impact slow.
  massAgainst(other, rider) {
    const mass = other.effectiveMass;
    if (rider.teamId === other.teamId || rider.state !== 'marching' ||
        !isCavalry(rider.unitTypeDef)) {
      return mass;
    }
    const unprepared = other.state === 'routing' || other.state === 'shattered' ||
      ShieldBlockCalculator.computeAngleOffShield(other, rider.pos) >= CombatConfig.flank.sideArcDeg;
    return unprepared ? mass / CombatConfig.charge.impactSlowUnpreparedMassDivisor : mass;
  },
};
