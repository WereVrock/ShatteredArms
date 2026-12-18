// ===== BannerConfig.js =====
// Tuning for the human bannerman (see Bannerman.js, SpearBrace.js,
// CombatResolutionSystem.js, render/mesh/BannerBuilder.js).

export const BannerConfig = {
  // Only this race gets an extra bannerman soldier (see Bannerman.eligible).
  race: 'human',

  // Units smaller than this (counting officers, before the banner slot)
  // don't get a bannerman — a tiny retinue carrying a banner reads wrong.
  minUnitSize: 4,

  // Ticks the banner may lie on the ground before the nearest soldier picks
  // it up and becomes the new bannerman. tickRateHz 15 => 1 real second.
  pickupDelayTicks: 15,
  // Only a soldier this close (metres) to where the banner fell may take it;
  // with nobody that close, or once the unit routs, the banner is lost for good.
  pickupRadius: 5,

  // Banner effect (see Bannerman.js). Soldier.activeMorale = morale +
  // bannerEffect is what routing and the other checks read.
  //   carried: flat bonus by the unit's banner count (carriedMoraleBonusByCount).
  //   no banner: effect drops to downMoraleStart, then drains at
  //   moraleDrainStartPerSecond, rising by moraleDrainRampPerSecond for
  //   every second down, capped at moraleDrainCapPerSecond.
  carriedMoraleBonusByCount: { 1: 10, 2: 15, 3: 18 },
  downMoraleStart: -1,
  moraleDrainStartPerSecond: 1,
  moraleDrainRampPerSecond: 0.5,
  moraleDrainCapPerSecond: 50,

  // Weapon stats for the bannerman's own improvised jab (banner pole used
  // like an unbraced spear). Deliberately weaker than a real spear — see
  // CombatConfig.WeaponMatchup.spear for the armed equivalent.
  jab: {
    toHitMod: 0.85,
    damage: 7,
    shieldDamage: 4,
    staggerThreshold: 14,
    powerMultiplier: 0.5
  },

  // How many of the bannerman's nearest living teammates retarget onto
  // whoever just struck him (see CombatResolutionSystem._protectBannerman).
  protectCount: 2,
  // Only teammates within this radius (world units) are eligible.
  protectRadiusSq: 6 * 6
};
