// ===== UnitSize.js =====
// Size rules of roster entries (player and AI): upgrading and reinforcing.
// Pure data, no UI, no sim.
//
// Upgrade: a unit can be upgraded up to MAX_UPGRADES times, becoming x2 and
// then x3 of its base size. The new soldiers arrive alive. XP and level
// belong to the unit and are not touched. The level of upgrade is derived
// from maxCount, so no extra field is saved.
//
// The unique goblin units and the commander's retinue never change size
// (the retinue still grows through the commander's own skill).
//
// Reinforce: restores at most one base unit's worth of soldiers.

import { CampaignConfig } from './CampaignConfig.js';

export const MAX_UPGRADES = 2;

const FIXED_SIZE_TYPE_IDS = new Set([
  'goblinChargob',
  'goblinWarlordRetinue'
]);

const ONE_UPGRADE_TYPE_IDS = new Set(['goblinMegabowman', 'goblinHoundHandler', 'freeFolkHorseHerder']);

export function maxUpgradesFor(typeId) {
  if (typeId === 'goblinChargob') return 0;
  return ONE_UPGRADE_TYPE_IDS.has(typeId) ? 1 : MAX_UPGRADES;
}

// Soldier count of one not-upgraded unit of this entry's type.
export function baseSizeOf(entry) {
  const base = CampaignConfig.defaultSizes[entry.typeId];
  if (typeof base === 'number' && base > 0) return Math.min(base, entry.maxCount);
  return entry.maxCount;
}

// Times the entry has been upgraded. Can exceed MAX_UPGRADES for units that
// were merged in an older save; those keep their size.
export function upgradeLevel(entry) {
  const base = CampaignConfig.defaultSizes[entry.typeId];
  if (!base || entry.hasChampion || FIXED_SIZE_TYPE_IDS.has(entry.typeId)) return 0;
  return Math.max(0, Math.ceil(entry.maxCount / base) - 1);
}

export function canUpgrade(entry) {
  return !!entry
    && !entry.hasChampion
    && !FIXED_SIZE_TYPE_IDS.has(entry.typeId)
    && !!CampaignConfig.defaultSizes[entry.typeId]
    && upgradeLevel(entry) < maxUpgradesFor(entry.typeId);
}

// { maxCount, added } of the next upgrade, or null when not allowed.
export function previewUpgrade(entry) {
  if (!canUpgrade(entry)) return null;
  const maxCount = CampaignConfig.defaultSizes[entry.typeId] * (upgradeLevel(entry) + 2);
  return { maxCount, added: maxCount - entry.maxCount };
}

// Applies one upgrade. Returns the number of soldiers added (0 = refused).
export function upgrade(entry) {
  const plan = previewUpgrade(entry);
  if (!plan) return 0;
  entry.maxCount = plan.maxCount;
  entry.aliveCount += plan.added;
  return plan.added;
}

// "\u00d72" / "\u00d73" for an upgraded unit, '' otherwise.
export function sizeLabel(entry) {
  const level = upgradeLevel(entry);
  return level > 0 ? `\u00d7${level + 1}` : '';
}

// How many soldiers one reinforce would restore.
export function reinforceAmount(entry) {
  const missing = Math.max(0, entry.maxCount - entry.aliveCount);
  return Math.min(missing, baseSizeOf(entry));
}

// Applies one reinforce to the entry. Returns the number of soldiers added.
export function reinforce(entry) {
  const amount = reinforceAmount(entry);
  entry.aliveCount += amount;
  // Back at base size: the empty officer places are filled again.
  if (entry.aliveCount >= baseSizeOf(entry)) entry.officersLost = [];
  return amount;
}
