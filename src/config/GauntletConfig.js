// ===== GauntletConfig.js =====
// Biome advantage/disadvantage used only by the campaign's goblin Gauntlet
// (see CampaignGauntlet.js): the LAST battle's terrain nudges a unit's
// effective power up or down by category before the weighted-random
// winner is picked, so where you just fought matters a little.
//
// This is a simple categorical table, not a simulated terrain effect:
// 'cavalry' is any mounted type (UnitClasses.isCavalry), 'ranged' is any
// bow user, everything else is 'infantry'. Values are plain multipliers on
// power; 1 is neutral. None of the goblin types currently eligible for the
// Gauntlet (see CampaignGauntlet.GAUNTLET_ELITE_OF) are cavalry, so that
// column has no effect today — kept for when one is.
import { isCavalry } from './UnitClasses.js';

const NEUTRAL = { cavalry: 1.0, ranged: 1.0, infantry: 1.0 };

export const BiomeGauntletMatchup = {
  grassland: { cavalry: 1.10, ranged: 1.00, infantry: 1.00 },
  woodland:  { cavalry: 0.85, ranged: 0.90, infantry: 1.05 },
  marsh:     { cavalry: 0.75, ranged: 1.00, infantry: 1.00 },
  highland:  { cavalry: 0.85, ranged: 1.10, infantry: 1.00 },
  arid:      { cavalry: 1.05, ranged: 1.10, infantry: 1.00 },
  ruins:     { cavalry: 0.80, ranged: 0.90, infantry: 1.10 },
  river:     { cavalry: 0.85, ranged: 1.00, infantry: 1.00 },
  steppes:   { cavalry: 1.15, ranged: 1.05, infantry: 1.00 },
  jungle:    { cavalry: 0.70, ranged: 0.85, infantry: 1.05 },
  wasteland: { cavalry: 1.00, ranged: 1.05, infantry: 1.00 },
  oasis:     { cavalry: 1.05, ranged: 1.00, infantry: 1.00 },
  seaside:   { cavalry: 1.00, ranged: 1.00, infantry: 1.00 },
  volcanic:  { cavalry: 0.85, ranged: 1.00, infantry: 1.00 }
};

function categoryOf(typeDef) {
  if (!typeDef) return 'infantry';
  if (isCavalry(typeDef)) return 'cavalry';
  if (typeDef.weaponType === 'bow') return 'ranged';
  return 'infantry';
}

// Multiplier for `typeDef` on `biomeId`. An unknown/missing biome (no
// battle fought yet) applies no modifier at all.
export function biomeMultiplierFor(biomeId, typeDef) {
  const table = (biomeId && BiomeGauntletMatchup[biomeId]) || NEUTRAL;
  return table[categoryOf(typeDef)] ?? 1.0;
}
