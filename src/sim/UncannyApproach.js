// Uncanny Approach: skeleton swordsmen walk up to a spear wall in a way the
// line cannot answer. The wall works at half strength against them: the
// frontal damage and attack speed penalties and the second-rank strike.
import { isUndeadType } from '../config/RaceConfig.js';

export const UncannyApproach = {
  WALL_EFFECT: 0.5,

  appliesTo(typeDef) {
    return !!typeDef && isUndeadType(typeDef) &&
      typeDef.weaponType === 'sword' && typeDef.noSwordSpecialistBonuses !== true;
  },

  // Share of a spear wall's effect that works against this attacker.
  wallEffectAgainst(soldier) {
    // A man who has just leapt in is already past the points (LeapSystem).
    if (soldier.leapStrikeTicks > 0) return 0;
    return UncannyApproach.appliesTo(soldier.unitTypeDef) ? UncannyApproach.WALL_EFFECT : 1;
  }
};
