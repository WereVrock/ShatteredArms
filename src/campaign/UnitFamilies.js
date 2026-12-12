// ===== UnitFamilies.js =====
// Family classification for unit types, plus the offer-rolling logic used
// by the campaign's initial picker, between-battle rewards, and AI roster
// generator.
//
// The FAMILIES tables are still used elsewhere (Custom Battle palette
// grouping, family-of lookups), but the CAMPAIGN offer roller no longer
// uses them: campaign offers are drawn from a flat pool of every type id
// (human + goblin, shielded + unshielded) with NO pairing rules.
// Duplicates are allowed, shielded/unshielded variants are independent
// draws, and goblin types are eligible in the campaign.
//
// Campaign availability. A unit type can opt out of the campaign per side
// with two optional bools on its UnitTypes entry (absent = available):
//   campaignPlayerAvailable: false  -> never offered to / sold to the player
//   campaignAiAvailable: false      -> never fielded by campaign enemies
// The pool getters take an optional `side` ('player' | 'ai'). With no side
// they return the unfiltered list, which is what Custom Battle and
// multiplayer want. The offer rollers default to the 'player' side; the AI
// roster generator passes 'ai' explicitly.
//
// `isUndead` is a UNIT-level trait, not a type variant. Rolls therefore
// produce { typeId, isUndead } offers rather than bare type ids. The
// skeleton roll is per card. RaceConfig.supportsUndead decides whether a
// given type can carry the flag, so a goblin offer never comes out undead
// even if the caller asked for one.
//
// Pure data + pure functions, no state.

import { raceSupportsUndead } from '../config/RaceConfig.js';
import { UnitTypes } from '../config/UnitTypes.js';
import { SettingsStore } from '../ui/settings/SettingsStore.js';

const FAMILIES = {
  spear:    { shielded: 'spearman',   unshielded: 'spearmanNoShield' },
  shortSpear: { shielded: 'shortSpearman', unshielded: 'shortSpearmanNoShield' },
  sword:    { shielded: 'swordsman',  unshielded: 'swordsmanNoShield' },
  archer:   { shielded: 'archer',     unshielded: 'archer' },
  horsemen: { shielded: 'horsemen',   unshielded: 'horsemenNoShield' }
};

const TYPE_TO_FAMILY = {};
for (const family of Object.keys(FAMILIES)) {
  const entry = FAMILIES[family];
  TYPE_TO_FAMILY[entry.shielded] = family;
  TYPE_TO_FAMILY[entry.unshielded] = family;
}

// Goblin type ids. Kept as a separate list so the campaign roller, the AI
// roster generator, and the Custom Battle palette can all ask for "the
// goblin types" without duplicating the enumeration.
const GOBLIN_TYPE_IDS = [
  'goblinSwordsman',
  'goblinSwordsmanNoShield',
  'eliteGoblinSwordsman',
  'eliteGoblinSwordsmanNoShield',
  // Slave sits with the swordsman family — it is a goblin swordsman
  // stripped to half HP, no shield, no attack-speed bonus, and the
  // WORTHLESS property instead of DIRTY_FIGHTING. Placed here rather
  // than with the archers so the pool reads in family order: sword
  // block, then spear block, then ranged.
  'goblinSlave',
  'goblinSpearman',
  'goblinSpearmanNoShield',
  'goblinShortSpearman',
  'goblinShortSpearmanNoShield',
  'eliteGoblinSpearman',
  'eliteGoblinSpearmanNoShield',
  'eliteGoblinShortSpearman',
  'eliteGoblinShortSpearmanNoShield',
  'goblinArcher',
  'eliteGoblinArcher',
  'goblinMegabowman',
  'goblinHoundHandler',
  'goblinChargob'
];

// Hobgoblins: part of the pool and of the goblin race selection.
const HOBGOBLIN_TYPE_IDS = [
  'hobgoblinWarrior',
  'hobgoblinSpearman',
  'hobgoblinShortSpearman',
  'hobgoblinArcher',
  'hobgoblinSwordsman'
];

// Elves, dwarves, orcs and trolls: Custom Battle / multiplayer only. Their unit types
// carry campaign*Available: false, so the campaign pools filter them out by
// side; with no side (Custom Battle, multiplayer) they are in the pool.
const ELF_TYPE_IDS = [
  'elfSwordsman',
  'elfSwordsmanNoShield',
  'elfSpearman',
  'elfSpearmanNoShield',
  'elfArcher',
  'elfHorsemen'
];

const DWARF_TYPE_IDS = [
  'dwarfWarrior',
  'dwarfWarriorNoShield',
  'dwarfSpearman',
  'dwarfSpearmanNoShield',
  'dwarfShortSpearman',
  'dwarfShortSpearmanNoShield',
  'dwarfCrossbowman'
];

const ORC_TYPE_IDS = [
  'orcWarrior',
  'orcWarriorNoShield',
  'orcSpearman',
  'orcSpearmanNoShield',
  'orcArcher',
  'orcBrute',
  'orcBeastRider'
];

// Mercenary army roster, locked to an explicit whitelist rather than a
// blacklist of other races: a new unit type must be added here by hand to
// become recruitable as a mercenary. Humans and basic (non-elite) goblins
// only — no hound handlers, chargobs or megabowmen (too strong/specialist
// for a hired-sword army), no goblin elites, hobgoblins, or other races.
const MERCENARY_TYPE_IDS = [
  'spearman', 'spearmanNoShield',
  'shortSpearman', 'shortSpearmanNoShield',
  'swordsman', 'swordsmanNoShield',
  'archer',
  'horsemen', 'horsemenNoShield',
  'goblinSwordsman', 'goblinSwordsmanNoShield',
  'goblinSlave',
  'goblinSpearman', 'goblinSpearmanNoShield',
  'goblinShortSpearman', 'goblinShortSpearmanNoShield',
  'goblinArcher'
];

const TROLL_TYPE_IDS = [
  'troll',
  'trollJuvenile',
  'trollYoungling',
  // Goblin slaves driven ahead of the clan — cheap bodies to soak the
  // first blows while the trolls close. Not goblin-army units: they only
  // enter the pool through the troll army filter below.
  'goblinSlave',
  'goblinSlaveShortSpearman'
];

// Army race selection (campaign start and Custom Battle palette). Limits what
// the player recruits; campaign enemies always draw from the full pool.
export const ARMY_RACES = [
  {
    id: 'free',
    name: 'Free selection',
    description: 'Every unit: humans, goblins, goblin elites, hobgoblins, elves, dwarves, orcs and trolls.'
  },
  {
    id: 'goblin',
    name: 'Goblins',
    description: 'Only goblins, goblin elites and hobgoblins.'
  },
  {
    id: 'mercenaries',
    name: 'Mercenaries',
    description: 'Humans, goblins and skeletons for hire. No goblin elites, hobgoblins, hound handlers, chargobs or megabowmen.'
  },
  {
    // Custom Battle only: every unit that can rise undead, as skeletons.
    id: 'skeleton',
    name: 'Skeletons',
    description: 'Undead army: skeleton versions of every unit that can rise.'
  },
  // The four below are Custom Battle / multiplayer armies of their own.
  {
    id: 'elf',
    name: 'Elves',
    description: 'Elven army: fast, accurate and fragile. Blade dancers, spearmen, rangers and silver riders.'
  },
  {
    id: 'dwarf',
    name: 'Dwarves',
    description: 'Dwarven army: slow, armoured and stubborn. Ironguard, spearmen and crossbow thunderers.'
  },
  {
    id: 'orc',
    name: 'Orcs',
    description: 'Orc horde: huge, strong and badly disciplined. Warriors, spearmen, archers, brutes and chargob riders.'
  },
  {
    id: 'troll',
    name: 'Trolls',
    description: 'Troll clan: few, huge and regenerating. Club-swinging giants, the young they drive ahead of them, and goblin slaves driven ahead of all of them.'
  }
];

export function armyRaceId(id) {
  return ARMY_RACES.some(r => r.id === id) ? id : 'free';
}

// ARMY_RACES entries worth showing in a picker: elf/dwarf/orc/troll are
// experimental content, hidden until the player opts in (Settings ›
// Gameplay › Experimental features — same gate as Saga and the
// experimental AI tier; see ChampionConfig.areChampionsEnabled for the
// established pattern). 'free' still includes every race once picked —
// only the DEDICATED single-race entries are gated.
const EXPERIMENTAL_ARMY_RACE_IDS = new Set(['elf', 'dwarf', 'orc', 'troll']);

export function visibleArmyRaces() {
  if (SettingsStore.get().enableTestFeatures === true) return ARMY_RACES;
  return ARMY_RACES.filter(r => !EXPERIMENTAL_ARMY_RACE_IDS.has(r.id));
}

// Goblin army hires only (not AI, not other armies, not 'free'): once the
// campaign's free slave army unlocks (see CampaignFlow.handleBattleEnded),
// slaves no longer need recruiting and elites are earned only through the
// Gauntlet (CampaignGauntlet.js) rather than bought outright. The caller
// passes this in explicitly via `excludeTypeIds` once the flag is set — it
// is not baked into the pool unconditionally, since it should not apply
// from the very start of a goblin campaign.
export const GOBLIN_ARMY_HIRE_UNLOCK_EXCLUDE_IDS = [
  'goblinSlave',
  'eliteGoblinSwordsman', 'eliteGoblinSwordsmanNoShield',
  'eliteGoblinSpearman', 'eliteGoblinSpearmanNoShield',
  'eliteGoblinShortSpearman', 'eliteGoblinShortSpearmanNoShield',
  'eliteGoblinArcher'
];

function filterForArmy(typeIds, armyRace) {
  if (armyRace === 'goblin') {
    return typeIds.filter(id => GOBLIN_TYPE_IDS.includes(id) || HOBGOBLIN_TYPE_IDS.includes(id));
  }
  if (armyRace === 'elf') return typeIds.filter(id => ELF_TYPE_IDS.includes(id));
  if (armyRace === 'dwarf') return typeIds.filter(id => DWARF_TYPE_IDS.includes(id));
  if (armyRace === 'orc') return typeIds.filter(id => ORC_TYPE_IDS.includes(id));
  if (armyRace === 'troll') return typeIds.filter(id => TROLL_TYPE_IDS.includes(id));
  if (armyRace === 'skeleton') {
    return typeIds.filter(id => UnitTypes[id] && raceSupportsUndead(UnitTypes[id]));
  }
  if (armyRace === 'mercenaries') {
    // Locked whitelist (see MERCENARY_TYPE_IDS) — skeletons still come from
    // the undead flag on these, but no new unit type enters automatically.
    return typeIds.filter(id => MERCENARY_TYPE_IDS.includes(id));
  }
  return typeIds;
}

// Campaign sides and the UnitTypes flag that gates each one.
const SIDE_FLAG = {
  player: 'campaignPlayerAvailable',
  ai: 'campaignAiAvailable'
};

// True when the type may appear on `side`. No side (or an unknown side)
// means no filtering. A missing type def counts as available so a stale id
// is handled by the caller's own size/def checks rather than silently
// vanishing from the pool here.
function isAvailableForSide(typeId, side) {
  if (!side) return true;
  const flag = SIDE_FLAG[side];
  if (!flag) return true;
  const typeDef = UnitTypes[typeId];
  if (!typeDef) return true;
  return typeDef[flag] !== false;
}

function filterForSide(typeIds, side) {
  return typeIds.filter(id => isAvailableForSide(id, side));
}

// Resolves the isUndead flag against the type's race. A goblin (or any
// other race with supportsUndead === false) always comes back living.
function resolveUndead(typeId, wantUndead) {
  if (!wantUndead) return false;
  const typeDef = UnitTypes[typeId];
  return !!typeDef && raceSupportsUndead(typeDef);
}

export const UnitFamilies = {
  familyOf(typeId) {
    return TYPE_TO_FAMILY[typeId] || typeId;
  },

  // Human type ids. Optional `side` filters by campaign availability.
  allTypeIds(side = null) {
    return filterForSide(Object.keys(TYPE_TO_FAMILY), side);
  },

  allFamilyNames() {
    return Object.keys(FAMILIES);
  },

  // Goblin type ids. Optional `side` filters by campaign availability.
  goblinTypeIds(side = null) {
    return filterForSide(GOBLIN_TYPE_IDS, side);
  },

  isGoblinTypeId(typeId) {
    return GOBLIN_TYPE_IDS.includes(typeId);
  },

  // True when the type may appear in the campaign on `side`.
  isCampaignAvailable(typeId, side) {
    return isAvailableForSide(typeId, side);
  },

  // Flat pool used by the campaign's offer rollers and the AI roster
  // generator: every human family variant plus every goblin variant.
  // Optional `side` filters by campaign availability; with no side the
  // full pool comes back (Custom Battle relies on this). Optional
  // `excludeTypeIds` drops specific ids on top (see
  // GOBLIN_ARMY_HIRE_UNLOCK_EXCLUDE_IDS) — only the player-facing offer
  // rollers pass one.
  campaignPoolTypeIds(side = null, armyRace = 'free', excludeTypeIds = null) {
    // Set: goblinSlave is listed in both the goblin and the troll ids.
    const pool = filterForArmy(filterForSide(
      [...new Set([...Object.keys(TYPE_TO_FAMILY), ...GOBLIN_TYPE_IDS, ...HOBGOBLIN_TYPE_IDS,
        ...ELF_TYPE_IDS, ...DWARF_TYPE_IDS, ...ORC_TYPE_IDS, ...TROLL_TYPE_IDS])],
      side
    ), armyRace);
    if (!excludeTypeIds || excludeTypeIds.length === 0) return pool;
    return pool.filter(id => !excludeTypeIds.includes(id));
  },

  // Palette type ids for the Custom Battle setup screen. Always the full,
  // unfiltered pool: campaign availability flags do not apply there.
  customBattlePaletteTypeIds(armyRace = 'free') {
    return this.campaignPoolTypeIds(null, armyRace);
  },

  // True when a and b are the same type, or shielded/unshielded variants
  // of the same base unit.
  sameFamily(a, b) {
    return this.familyOf(a) === this.familyOf(b);
  },

  // Type id for a family, resolved against the desired shield state.
  // Archers have no shield variant; the request is silently ignored for
  // them. Kept as a utility even though the campaign roller no longer
  // pairs cards by family.
  typeForFamily(familyName, wantShield) {
    const entry = FAMILIES[familyName];
    if (!entry) return null;
    return wantShield ? entry.shielded : entry.unshielded;
  },

  // Random unit offer from the campaign pool for `side` (default
  // 'player'). No pairing rules, no family exclusion, duplicates allowed.
  // The isUndead flag is resolved against the type's race (see
  // resolveUndead): a goblin type always comes back living.
  randomOffer({ skeletonChance = 0, side = 'player', armyRace = 'free', excludeTypeIds = null } = {}) {
    const pool = this.campaignPoolTypeIds(side, armyRace, excludeTypeIds);
    const typeId = pool[Math.floor(Math.random() * pool.length)];
    return {
      typeId,
      isUndead: resolveUndead(typeId, Math.random() < skeletonChance)
    };
  },

  // Random goblin-only offer for `side` (default 'player'). Used by the
  // reward roller's guaranteed-goblin slot.
  randomGoblinOffer({ skeletonChance = 0, side = 'player', armyRace = 'free', excludeTypeIds = null } = {}) {
    let pool = filterForArmy(this.goblinTypeIds(side), armyRace);
    if (excludeTypeIds && excludeTypeIds.length > 0) {
      pool = pool.filter(id => !excludeTypeIds.includes(id));
    }
    const typeId = pool[Math.floor(Math.random() * pool.length)];
    return {
      typeId,
      isUndead: resolveUndead(typeId, Math.random() < skeletonChance)
    };
  }
};