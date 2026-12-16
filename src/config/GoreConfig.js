// Gore tuning. Looks only: nothing here changes how a battle plays out.

// Chance that a death cuts something off (head, leg, hand, horse part).
const CutRate = { none: 0, low: 0.1, medium: 0.3, high: 0.6 };

export const GoreConfig = {
  // By what landed the killing blow (see cutWeaponOf). Anything not listed
  // cuts nothing.
  cutRateByWeapon: {
    sword: CutRate.medium,       // officers and sword scythes too
    battleAxe: CutRate.high,
    bite: CutRate.low,           // hounds
    chargob: CutRate.low,        // the beast, and its orc rider
    spear: CutRate.none,
    shortSpear: CutRate.none,
    lance: CutRate.none,
    arrow: CutRate.none,         // any missile
    bow: CutRate.none,           // an archer fighting hand to hand
    club: CutRate.none,
    giantClub: CutRate.none
  }
};

// What a melee attacker hits with, as a key of cutRateByWeapon.
export function cutWeaponOf(attacker) {
  const type = attacker.unitTypeDef;
  if (type.mountType === 'chargob') return 'chargob';
  if (attacker.officer) return 'sword';
  // Goblin slaves swing a club on a sword's stats.
  if (type.clubWeapon || type.shieldAttack || (type.weaponType === 'sword' && attacker.bodyVariant === 'goblinSlave')) return 'club';
  return type.weaponModel || type.weaponType;
}

export function cutRateFor(soldier) {
  return GoreConfig.cutRateByWeapon[soldier.lastHitWeapon] ?? CutRate.none;
}
