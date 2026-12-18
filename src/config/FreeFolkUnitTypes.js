// Experimental militia. They use human combat rules, no banner. One lieutenant per unit, looking like any
// other man but for a hat feather (plainOfficer).
export function freeFolkTypes({ spearman, archer, horsemen }) {
  const make = (base, id, displayName, extra = {}) => ({
    ...base, id, displayName, discipline: 'low', breakoffRange: 10,
    hasShield: false, shieldSide: null, helmetType: 'herderHat',
    raceModifiers: { maxMoraleAdd: -0.3 }, stubborn: true, noBanner: true, singleLieutenant: true, plainOfficer: true, gridSizeMultiplier: 1.5,
    campaignPlayerAvailable: false, campaignAiAvailable: false, campaignAvailable: false,
    description: 'Poorly disciplined militia. Stubborn: with at least eight soldiers alive, morale recovers twice as fast and the unit can rally after repeated routs.',
    ...extra
  });
  const rider = make(horsemen, 'freeFolkHorsemen', 'Free Folk Horsemen', { baseUnitSize: 23 });
  return {
    freeFolkSpearman: make(spearman, 'freeFolkSpearman', 'Free Folk Spearmen', { baseUnitSize: 23 }),
    freeFolkCrossbowman: make(archer, 'freeFolkCrossbowman', 'Free Folk Crossbowmen', {
      baseUnitSize: 18, rangedWeaponType: 'crossbow', rangedCooldownTicks: 55
    }),
    freeFolkHorsemen: rider,
    freeFolkHorseHerder: make(rider, 'freeFolkHorseHerder', 'Horse Herders', {
      baseUnitSize: 12, gridSizeMultiplier: 0.75, formationSpacing: 3.2, horseHerd: true,
      description: 'Loose riders each lead four horses. Horses cannot fight in melee, but join the charge. A wounded horse may flee; all flee if the riders die. Stubborn while at least eight riders live.'
    }),
    freeFolkHorse: {
      ...horsemen, id: 'freeFolkHorse', displayName: 'Herd Horse', baseHp: 27.5,
      mass: horsemen.mass * 0.8, hasShield: false, beast: true, noMorale: true,
      bodyVariant: 'riderlessBeast', mountType: 'horse', horseHerdAnimal: true,
      campaignAvailable: false, campaignPlayerAvailable: false, campaignAiAvailable: false
    }
  };
}
