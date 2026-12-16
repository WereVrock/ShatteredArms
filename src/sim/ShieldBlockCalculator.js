import { CombatConfig } from '../config/CombatConfig.js';
import { raceOf } from '../config/RaceConfig.js';
import { TWIN_SIDE_YAW } from './TwinGuard.js';

// Pure math: given an attack vector and defender facing/shield, compute block chance.
// No side effects, no state mutation — easy to unit test.
export class ShieldBlockCalculator {
// attackerWeaponType is optional. When supplied, a per-weapon block
  // multiplier from CombatConfig.shieldBlock.weaponTypeBlockMult is applied
  // on top of the arc/fatigue result — e.g. bows are easier to block than
  // thrusts. Missing entry = no change.
  // isMelee gates RaceConfig.meleeBlockMultiplier (currently dwarves only):
  // that bonus represents bracing against a close blow, not arrow resistance,
  // so ranged callers (ProjectileSystem) must leave it false.
  static computeBlockChance(defender, attackerPos, attackerWeaponType, isMelee = false) {
    if (!defender.hasShield || defender.shieldHp <= 0) return 0;

    const cfg = CombatConfig.shieldBlock;
    const twin = defender.unitTypeDef.twinShield === true;

    let baseChance;
    let bothFacing = false;
    if (twin) {
      // Two shields: the front one looks ahead, the other to the side (or
      // both ahead, see TwinGuard). The better-placed shield blocks; if both
      // look at the attacker the chance to be hit is halved against one's.
      const front = this._arcBlock(this.computeAngleOffShield(defender, attackerPos), cfg);
      const side = defender.twinFront
        ? front
        : this._arcBlock(this._angleOffYaw(defender, attackerPos, TWIN_SIDE_YAW), cfg);
      baseChance = Math.max(front, side);
      bothFacing = front >= cfg.baseBlockChance && side >= cfg.baseBlockChance;
    } else {
      baseChance = this._arcBlock(this.computeAngleOffShield(defender, attackerPos), cfg);
    }

    const fatigueMult = this._fatigueMultiplier(defender.fatigue);
    let chance = baseChance * fatigueMult;
    if (defender.unitTypeDef.shieldStance === true && defender.unitTypeDef.fullShield !== true) chance *= CombatConfig.shieldStance.blockMult;

    if (attackerWeaponType) {
      const mod = cfg.weaponTypeBlockMult[attackerWeaponType];
      if (mod !== undefined) chance *= mod;
    }

    if (isMelee) {
      chance *= raceOf(defender.unitTypeDef).meleeBlockMultiplier ?? 1.0;
    }

    // Clamp at 1.0 — a block chance above 100% is meaningless and would
    // silently over-tune if the config multiplier were raised further.
    chance = Math.min(1, chance);
    if (bothFacing) chance = 1 - (1 - chance) * CombatConfig.twinShield.bothFacingHitMult;
    return chance;
  }

  // Block chance of one shield from its angle off the attack.
  static _arcBlock(angleOff, cfg) {
    if (angleOff <= cfg.innerArcDeg) return cfg.baseBlockChance;
    if (angleOff <= cfg.outerArcDeg) {
      const t = (angleOff - cfg.innerArcDeg) / (cfg.outerArcDeg - cfg.innerArcDeg);
      return cfg.baseBlockChance + t * (cfg.outerArcBlockChance - cfg.baseBlockChance);
    }
    return 0;
  }

  // Degrees between a shield looking along (facing + yaw) and the attacker.
  static _angleOffYaw(defender, attackerPos, yaw) {
    const toAttacker = Math.atan2(attackerPos.x - defender.pos.x, attackerPos.z - defender.pos.z);
    let diff = Math.abs(toAttacker - (defender.facing + yaw)) % (2 * Math.PI);
    if (diff > Math.PI) diff = 2 * Math.PI - diff;
    return diff * (180 / Math.PI);
  }

  // Public: degrees between the defender's facing and the direction the
  // attacker is coming from. 0 = directly ahead, 180 = directly behind.
  // Used both by the block calculation and by CombatResolutionSystem to
  // apply flank damage multipliers.
  static computeAngleOffShield(defender, attackerPos) {
    const toAttacker = Math.atan2(
      attackerPos.x - defender.pos.x,
      attackerPos.z - defender.pos.z
    );

    // Shield normal assumed to align with body facing (front-carried shield).
    let diff = Math.abs(toAttacker - defender.facing);
    diff = diff % (2 * Math.PI);
    if (diff > Math.PI) diff = 2 * Math.PI - diff;

    return diff * (180 / Math.PI);
  }

  static _fatigueMultiplier(fatigue) {
    const f = CombatConfig.fatigue;
    const t = Math.max(0, Math.min(1, fatigue / f.max));
    return f.minBlockMultiplierAtZeroFatigue + t * (1 - f.minBlockMultiplierAtZeroFatigue);
  }
}