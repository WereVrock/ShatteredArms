// ===== CampaignGauntlet.js =====
// The goblin campaign's "Gauntlet": the player picks exactly three roster
// units of comparable strength; nobody fights it out on a battlefield —
// the game rolls a power-weighted random winner (nudged by how well each
// unit's type suits the LAST battle's biome, see GauntletConfig). The
// winner is promoted to its elite version, keeping its own xp plus half of
// each loser's; the losers are removed from the roster outright.
//
// Pure data + pure functions. No UI, no sim.

import { CampaignConfig } from './CampaignConfig.js';
import { UnitTypes } from '../config/UnitTypes.js';
import { baseSizeOf } from './UnitSize.js';
import { previewPower } from './UnitPreview.js';
import { biomeMultiplierFor } from '../config/GauntletConfig.js';
import { unitLevelForXp } from './UnitXp.js';

// Base goblin type id -> its elite type id. Only types with BOTH a non-elite
// and an elite version can enter the Gauntlet — slaves, megabowmen, hound
// handlers and chargobs have no elite counterpart (see UnitTypes.js's
// "Elite goblins" section).
export const GAUNTLET_ELITE_OF = {
  goblinSwordsman: 'eliteGoblinSwordsman',
  goblinSwordsmanNoShield: 'eliteGoblinSwordsmanNoShield',
  goblinSpearman: 'eliteGoblinSpearman',
  goblinSpearmanNoShield: 'eliteGoblinSpearmanNoShield',
  goblinShortSpearman: 'eliteGoblinShortSpearman',
  goblinShortSpearmanNoShield: 'eliteGoblinShortSpearmanNoShield',
  goblinArcher: 'eliteGoblinArcher'
};

export function eliteTypeIdFor(typeId) {
  return GAUNTLET_ELITE_OF[typeId] || null;
}

// aliveCount against the x1 (non-elite, non-upgraded) version's max
// soldiers — the same "one base unit" measure UnitSize.js uses for pricing
// reinforcements, reused here per the Gauntlet's own fairness rule.
export function fillRateOf(entry) {
  return entry.aliveCount / Math.max(1, baseSizeOf(entry));
}

// A roster entry may enter the Gauntlet when it is a living, non-champion
// goblin type with soldiers left and a known elite counterpart.
export function isGauntletEligible(entry) {
  return !!entry && !entry.hasChampion && !entry.isUndead
    && entry.aliveCount > 0 && !!eliteTypeIdFor(entry.typeId);
}

// True when the spread between the highest and lowest fill rate among
// `entries` is within CampaignConfig.gauntletFillRateTolerance — the three
// chosen units must be in comparably fought-down shape to fight fairly.
export function fillRatesClose(entries) {
  const rates = entries.map(fillRateOf);
  return (Math.max(...rates) - Math.min(...rates)) <= CampaignConfig.gauntletFillRateTolerance;
}

function entryPower(entry) {
  return previewPower(UnitTypes[entry.typeId], false, entry.aliveCount);
}

// Runs one Gauntlet. `ids` must resolve to exactly three distinct roster
// entries; the caller (CampaignFlow) is responsible for the eligibility
// and fill-rate checks above before calling this. Mutates `roster` in
// place: the winner is promoted to its elite type (xp/level carried over
// plus half of each loser's xp, soldier count jittered — "they also
// receive from others"), the two losers are spliced out entirely.
//
// Returns { winner, winnerChance } where winner is the mutated, now-elite
// roster entry, and winnerChance is the probability (0..1) it actually had
// of winning the roll — for the result message. Returns null if `ids`
// didn't resolve to three distinct, promotable entries.
export function runGauntlet(roster, ids, biomeId) {
  const entries = ids.map(id => roster.find(e => e.id === id)).filter(Boolean);
  if (entries.length !== 3) return null;

  const weights = entries.map(e =>
    Math.max(0.001, entryPower(e) * biomeMultiplierFor(biomeId, UnitTypes[e.typeId])));
  const total = weights.reduce((a, b) => a + b, 0);

  let roll = Math.random() * total;
  let winnerIdx = entries.length - 1;
  for (let i = 0; i < entries.length; i++) {
    roll -= weights[i];
    if (roll <= 0) { winnerIdx = i; break; }
  }

  const winner = entries[winnerIdx];
  const winnerChance = weights[winnerIdx] / total;
  const losers = entries.filter((_, i) => i !== winnerIdx);

  const eliteTypeId = eliteTypeIdFor(winner.typeId);
  if (!eliteTypeId) return null;

  // Upgrade tier (x1/x2/x3, see UnitSize.js) carries over onto the elite
  // type rather than being lost — otherwise winning the Gauntlet would
  // shrink an upgraded unit back down to base size.
  const originalBase = baseSizeOf(winner);
  const upgradeMult = Math.max(1, Math.round(winner.maxCount / Math.max(1, originalBase)));
  const eliteBase = CampaignConfig.defaultSizes[eliteTypeId] || originalBase;

  // Own xp kept, plus half of each loser's accumulated xp.
  const xpGain = losers.reduce((sum, l) => sum + (l.xp || 0) * 0.5, 0);
  winner.xp = (winner.xp || 0) + xpGain;
  winner.level = unitLevelForXp(winner.xp);

  winner.typeId = eliteTypeId;
  winner.maxCount = eliteBase * upgradeMult;
  const jitter = 1 + (Math.random() * 2 - 1) * CampaignConfig.gauntletSoldierJitter;
  winner.aliveCount = Math.max(1, Math.min(winner.maxCount, Math.round(winner.aliveCount * jitter)));

  for (const loser of losers) {
    const idx = roster.indexOf(loser);
    if (idx >= 0) roster.splice(idx, 1);
  }

  return { winner, winnerChance };
}
