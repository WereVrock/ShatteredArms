// ===== Officers.js =====
// Turns the extra soldiers of a freshly built unit into its officers, and
// answers who of them is still there. Numbers: config/OfficerConfig.js.

import { OfficerStats, officersFor } from '../config/OfficerConfig.js';
import { upgradeLevel } from '../campaign/UnitSize.js';

// Soldier indices of the officers: spread through the unit. Index 0 is left
// alone where possible (the commander's retinue puts the champion there).
function officerIndices(size, count) {
  const out = [];
  for (let i = 0; i < count; i++) {
    let idx = Math.floor((size * (i + 1)) / (count + 1));
    if (idx === 0) idx = 1;
    if (idx < size && !out.includes(idx)) out.push(idx);
  }
  return out;
}

// True when the officer is lost: dead, or only the riderless mount is left.
// One who fled off the map is not.
function hasFallen(s) {
  return !!s.isRiderlessMount || (!s.isAlive() && s.state !== 'extracted');
}

export const Officers = {
  // Officer definitions for a unit about to be built with `count` soldiers.
  // Without an explicit upgrade level it is read from the size.
  plan(typeDef, count, isUndead, level) {
    if (isUndead || count <= 0) return [];
    return officersFor(typeDef, level ?? upgradeLevel({ typeId: typeDef.id, maxCount: count }));
  },

  // Call once, right after the unit's soldiers (officers included) are created.
  attach(unit, defs) {
    if (!defs || defs.length === 0) return;
    unit.officers = officerIndices(unit.soldiers.length, defs.length).map((idx, i) => {
      const s = unit.soldiers[idx];
      const stats = OfficerStats[defs[i].rank];
      s.officer = defs[i];
      s.maxHp = Math.round(s.maxHp * stats.hpMult);
      s.hp = s.maxHp;
      s.maxMorale += stats.moraleBonus;
      s.baseMaxMorale += stats.moraleBonus;
      s.morale += stats.moraleBonus;
      return s;
    });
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
      extracted: own.filter(s => s.state === 'extracted').length,
      leaderless: own.length > 0 && survived === 0
    };
  }
};
