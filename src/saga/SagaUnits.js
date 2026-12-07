// ===== SagaUnits.js =====
// Roster helpers for the Saga: labels, recruiting, healing, casualties.
import { UnitTypes } from '../config/UnitTypes.js';
import { raceOf } from '../config/RaceConfig.js';
import { CampaignConfig } from '../campaign/CampaignConfig.js';
import { CampaignRoster } from '../campaign/CampaignRoster.js';
import { CampaignArmy } from '../campaign/CampaignArmy.js';

export const MAX_WARBAND_UNITS = 9;

export function unitLabel(entry) {
  if (entry.customName) return entry.customName;
  const def = UnitTypes[entry.typeId];
  if (!def) return entry.typeId;
  const race = raceOf(def);
  const raceName = race && race.id !== 'human' ? `${race.displayName} ` : '';
  return `${entry.isUndead ? 'Skeleton ' : ''}${raceName}${def.displayName}`;
}

export function entrySize(typeId) {
  return CampaignConfig.defaultSizes[typeId] || 12;
}

// The warband (up to MAX_WARBAND_UNITS) fights beside the Warlord. Anything
// more is the Second Army (`fielded: false`), which never does.
export const inSecondArmy = e => !CampaignArmy.isFielded(e);

// Adds a recruit; into the Second Army when the warband is full.
export function addRecruit(state, spec) {
  if (!UnitTypes[spec.typeId]) return null;
  const e = CampaignRoster.addUnit(state.roster, spec.typeId, !!spec.isUndead);
  if (spec.n) {
    e.aliveCount = Math.min(spec.n, e.maxCount);
  }
  if (spec.level) e.level = spec.level;
  if (spec.name) e.customName = spec.name;
  CampaignArmy.placeNew(state.roster, e, MAX_WARBAND_UNITS);
  return e;
}

export function missingTotal(state) {
  let n = 0;
  for (const e of state.roster) n += Math.max(0, e.maxCount - e.aliveCount);
  return n;
}

// Restores `share` (0..1) of every unit's missing soldiers.
export function healAll(state, share) {
  let healed = 0;
  for (const e of state.roster) {
    const missing = Math.max(0, e.maxCount - e.aliveCount);
    const add = Math.min(missing, Math.ceil(missing * share));
    e.aliveCount += add;
    healed += add;
  }
  return healed;
}

// Fully restores the most hurt unit. Returns its entry or null.
export function healWorst(state) {
  let worst = null;
  let worstRatio = 1;
  for (const e of state.roster) {
    const r = e.aliveCount / Math.max(1, e.maxCount);
    if (r < worstRatio) { worstRatio = r; worst = e; }
  }
  if (worst) worst.aliveCount = worst.maxCount;
  return worst;
}

// Removes a share of one random living non-champion unit. Returns { entry, lost }.
export function hurtRandom(state, share, rng = Math.random) {
  const cands = state.roster.filter(e => !e.hasChampion && e.aliveCount > 1);
  if (!cands.length) return null;
  const e = cands[Math.floor(rng() * cands.length)];
  const lost = Math.max(1, Math.round(e.aliveCount * share));
  e.aliveCount = Math.max(1, e.aliveCount - lost);
  return { entry: e, lost };
}

// Goblins out of the tribe refill thinned goblin units. Returns how many went.
export function draftFromFolk(state, max) {
  let left = Math.min(max, state.folk);
  let taken = 0;
  const units = state.roster
    .filter(e => !e.hasChampion && !e.isUndead && e.aliveCount < e.maxCount && /goblin/i.test(e.typeId))
    .sort((a, b) => a.aliveCount / a.maxCount - b.aliveCount / b.maxCount);
  for (const e of units) {
    if (left <= 0) break;
    const add = Math.min(left, e.maxCount - e.aliveCount);
    e.aliveCount += add;
    left -= add;
    taken += add;
  }
  state.folk -= taken;
  return taken;
}

export function totalSoldiers(state) {
  return state.roster.reduce((n, e) => n + e.aliveCount, 0);
}
