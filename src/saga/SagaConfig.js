// ===== SagaConfig.js =====
// Tuning data for the experimental Saga campaign. No logic.
export const SagaConfig = {
  saveKey: 'shattered-arms-saga-v1',
  startingGold: 120,

  // The tribe walking behind the warband, and what it eats (days of food).
  tribe: {
    startingFolk: 140,
    startingFood: 12,
    // Folk lost per day without food, and per day with the Tide at its heels.
    hungerLoss: 6,
    stragglerLoss: 4,
    stragglerGap: 1,
    // Folk lost when the Tide catches the column.
    tideWinLoss: 10,
    tideDefeatLoss: 35
  },

  // Free slaves who join the Warlord's own battles and are gone afterwards.
  slaveLevy: { typeId: 'goblinSlave', n: 20 },

  // The Second Army's one raid a day (enemy counts are used as written).
  sorties: {
    maxUnits: 4,
    outriders: {
      label: 'Cut down the Tide\'s outriders', hint: 'Win: the Tide falls 1 day further behind.',
      enemy: [{ typeId: 'spearmanNoShield', n: 7, isUndead: true }, { typeId: 'swordsmanNoShield', n: 6, isUndead: true }],
      gap: 1
    },
    stores: {
      label: 'Raid the looters on the south road', hint: 'Win: 4 days of food and some gold.',
      enemy: [{ typeId: 'swordsman', n: 7 }, { typeId: 'archer', n: 6 }],
      food: 4, gold: [25, 45]
    }
  },

  // Battles are small on purpose: the rest of the warband is used elsewhere.
  defaultFieldCap: 4,

  tide: {
    // Gap (days) at or below which pickets of the Tide join ordinary fights.
    picketGap: 2,
    // After the Tide catches the warband and is beaten off.
    gapAfterCatch: 2,
    // Gap gained or lost per day by detachments.
    rearguardGapPerDay: 0.5,
    rearguardMaxGapPerDay: 1,
    // Share of a rearguard unit lost per day (grows as the Tide gets close).
    rearguardLossBase: 0.10,
    rearguardLossPerLevel: 0.04
  },

  detachments: {
    foragePerUnit: 1,
    forageLossChance: 0.15,
    forageLossShare: 0.12
  },

  rewards: {
    // Gold range per battle kind, used when the battle has no own reward.
    battle: [55, 85],
    elite: [110, 160],
    tide: [20, 40]
  },

  // Autoresolved (second column) battle.
  autoBattle: {
    maxTicks: 2000,
    // The column breaks off once it is down to this share of its men.
    withdrawAt: 0.55
  },

  // Scales every enemy count in the saga's battle specs (balance knob).
  enemyScale: 0.5,

  shop: {
    // Campaign unit prices are in the hundreds; the saga's purses are not.
    priceScale: 0.55,
    minPrice: 45,
    healPerSoldier: 1.5,
    food: { days: 4, price: 30 },
    kinds: {
      goblin: ['goblinSpearman', 'goblinSwordsman', 'goblinShortSpearman', 'goblinArcher', 'goblinHoundHandler'],
      human: ['spearman', 'swordsman', 'shortSpearman', 'archer', 'horsemen'],
      elite: ['eliteGoblinSwordsman', 'eliteGoblinSpearman', 'eliteGoblinShortSpearman', 'eliteGoblinArcher']
    }
  },

  // Biome of a forced Tide battle.
  tideBiome: 'marsh'
};
