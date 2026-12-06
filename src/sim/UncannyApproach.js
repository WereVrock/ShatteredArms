// Uncanny Approach: skeleton swordsmen walk up to a spear wall in a way the
// line cannot answer. The wall works at half strength against them: the
// frontal damage and attack speed penalties and the second-rank strike.

export const UncannyApproach = {
  WALL_EFFECT: 0.5,

  appliesTo(typeDef, isUndead) {
    return isUndead === true && !!typeDef &&
      typeDef.weaponType === 'sword' && typeDef.noSwordSpecialistBonuses !== true;
  },

  // Share of a spear wall's effect that works against this attacker.
  wallEffectAgainst(soldier) {
    return UncannyApproach.appliesTo(soldier.unitTypeDef, soldier.isUndead) ? UncannyApproach.WALL_EFFECT : 1;
  }
};
