// ===== Officers.js =====
// Turns the extra soldiers of a freshly built unit into its officers, and
// answers who of them is still there. Numbers: config/OfficerConfig.js.

import { OfficerStats, officersFor } from '../config/OfficerConfig.js';
import { upgradeLevel } from '../campaign/UnitSize.js';
import { isUndeadType } from '../config/RaceConfig.js';
import { officerIndices as lineIndices } from './OfficerSeats.js';

// Crew units only: soldier indices of the officers, in the order of `defs`
// (captain first). The FIRST indices fill the back row (see FormationGrid), so
// the officers take the middle of the back row: the captain in the centre with
// a lieutenant on each side. Line units use OfficerSeats.officerIndices.
function crewOfficerIndices(size, count, cols) {
  const remainder = size % Math.max(1, cols);
  const backRow = Math.min(size, remainder > 0 ? remainder : cols);
  const first = Math.max(0, Math.floor((backRow - count) / 2));
  const slots = [];
  for (let i = 0; i < count && first + i < size; i++) slots.push(first + i);
  // Slots run left to right; the captain (defs[0]) takes the middle one.
  if (slots.length === 3) return [slots[1], slots[0], slots[2]];
  return slots;
}

// True when the officer is lost: dead, or only the riderless mount is left.
// One who fled off the map is not.
function hasFallen(s) {
  return !!s.isRiderlessMount || (!s.isAlive() && s.state !== 'extracted');
}

export const Officers = {
  // Officer definitions for a unit about to be built with `count` soldiers.
  // Without an explicit upgrade level it is read from the size.
  // `missing` is a list of ranks lost and not replaced yet: a dead captain
  // leaves the captain's place empty, a dead lieutenant a lieutenant's.
  plan(typeDef, count, level, missing = []) {
    if (isUndeadType(typeDef) || count <= 0) return [];
    const defs = officersFor(typeDef, level ?? upgradeLevel({ typeId: typeDef.id, maxCount: count }));
    const gaps = [...missing];
    return defs.filter(d => {
      const i = gaps.indexOf(d.rank);
      if (i < 0) return true;
      gaps.splice(i, 1);
      return false;
    });
  },

  // Call once, right after the unit's soldiers (officers included) are created.
  // `seats` { hasBanner } picks the line layout (see OfficerSeats.js); leave
  // it out for crew units, which keep their officers in the back row.
  attach(unit, defs, seats) {
    if (!defs || defs.length === 0) return;
    const cols = unit.formationCols || 1;
    const total = unit.soldiers.length;
    const idxs = seats
      ? lineIndices(total, defs, cols, !!seats.hasBanner)
      : crewOfficerIndices(total, defs.length, cols);
    unit.officers = idxs.map((idx, i) => {
      if (idx < 0 || !unit.soldiers[idx]) return null;
      const s = unit.soldiers[idx];
      const stats = OfficerStats[defs[i].rank];
      s.officer = defs[i];
      s.maxHp = Math.round(s.maxHp * stats.hpMult);
      s.hp = s.maxHp;
      s.maxMorale += stats.moraleBonus;
      s.baseMaxMorale += stats.moraleBonus;
      s.morale += stats.moraleBonus;
      return s;
    }).filter(Boolean);
  },

  // The unit's soldiers without its officers.
  rankAndFile(unit) {
    return unit.soldiers.filter(s => !s.officer);
  },

  hasFallen,

  // { total, survived, fallen, extracted, leaderless } of a unit's officers.
  // A living commander (champion) counts as one of them: his retinue does not
  // shatter while he stands.
  report(unit) {
    const own = unit.officers || [];
    const all = unit.championSoldier ? [...own, unit.championSoldier] : own;
    const survived = all.filter(s => !hasFallen(s)).length;
    return {
      total: all.length,
      survived,
      fallen: own.filter(hasFallen).length,
      fallenRanks: own.filter(hasFallen).map(s => s.officer.rank),
      extracted: own.filter(s => s.state === 'extracted').length,
      leaderless: own.length > 0 && survived === 0
    };
  }
};
