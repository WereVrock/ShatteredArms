// ===== RaceConfig.js =====
// Race-level physical modifiers. A race is orthogonal to a UnitClass:
// UnitClass classifies a type's TACTICAL ROLE (spear line, skirmisher,
// cavalry) for the AI; race classifies its PHYSICAL BODY (goblin, human)
// and drives cross-cutting numeric modifiers that apply to every weapon
// and every unit archetype of that race.
//
// Why a separate module rather than per-type overrides:
//   Adding a goblin counterpart to an existing type is a one-line call
//   to the goblinOf() helper in UnitTypes.js. If race modifiers lived
//   per-type, every goblin unit added later would re-declare the same
//   "0.6 damage, 0.8 speed, 2x unit size" numbers, and balancing the
//   race would mean editing every entry. Here, balance lives in one
//   place and adding a new goblin type changes nothing in this file.
//
// What a race does NOT do:
//   - It does not change the WeaponMatchup table. Weapon damage is a
//     property of the WEAPON; a race scales it multiplicatively. This
//     keeps the matchup table authoritative for base numbers and lets
//     race balance live in one place.
//   - It does not change unitClasses. A goblin swordsman is still a
//     swordsman class for AI purposes; the AI never reads race.
//   - It does not override per-type stats. A goblin archer and a goblin
//     spearman share the race's damage multiplier but keep their own
//     baseHp, weapon, etc. — race is a cross-cutting layer, not a
//     replacement for per-type data.
//
// Fields:
//   id                        — canonical id, matches UnitType.race
//   displayName               — UI / debug
//   damageMultiplier          — outgoing damage multiplier, applied to
//                               base weapon damage in melee
//                               (CombatResolutionSystem._resolveAttack)
//                               and (via the same pattern, threaded
//                               through Projectile) in ranged resolution.
//                               1.0 = no change.
//   moveSpeedMultiplier       — multiplies Soldier.effectiveMoveSpeed,
//                               applied AFTER equipment penalties so it
//                               stacks cleanly (a shielded goblin
//                               spearman carries all three modifiers).
//   unitSizeMultiplier        — multiplies the soldier count of a unit
//                               built from a scenario's rows/cols
//                               template. Read by
//                               FormationFactory.createGridUnit. NOT
//                               applied to createUnitWithCount, where
//                               the scenario passes an explicit
//                               surviving soldier count.
//   incomingDamageMultipliers — { weaponType: multiplier } applied when a
//                               soldier of this race is the DEFENDER.
//                               Keys are the attacker's weaponType.
//                               Missing keys default to 1.0 (no change).
//   defaultHelmetType         — reserved for a future race-level helmet
//                               default; not consumed today.
import { Property } from './Properties.js';

export const Races = {
  human: {
    id: 'human',
    displayName: 'Professional',
    damageMultiplier: 1.0,
    moveSpeedMultiplier: 1.0,
    unitSizeMultiplier: 1.0,
    // HP applied to every unit of this race, multiplying unitTypeDef.baseHp
    // in the Soldier constructor. 1.0 = no change; goblins go below 1.0.
    hpMultiplier: 1.0,
    // Morale ceiling, multiplying MoraleConfig.maxMorale. The Soldier
    // constructor sets maxMorale and the starting morale from this;
    // MoraleSystem is responsible for respecting the per-soldier ceiling
    // at regen time — see the note on that field in MoraleSystem.
    maxMoraleMultiplier: 1.0,
    // Multiplies fatigue DRAIN per action (attack, block-attempt, charge).
    // Does not affect regen. Above 1.0 = the race tires faster.
    fatigueDrainMultiplier: 1.0,
    incomingDamageMultipliers: {},

    // Qualitative trait flags. See Properties.js. Human units carry none —
    // the empty list is declared explicitly so the field exists on every
    // race record and callers can read it without a null check.
    properties: []
  },

  // Skeleton: a faction of its own (never a flagged human). Its unit types
  // (UnitTypes.js, built by skeletonOf) carry race 'skeleton'. The record
  // itself is neutral like the human one; the undead rules live in
  // CombatConfig.skeleton / SkeletonDamageModifiers and are switched on by
  // `undead: true` (Soldier reads it through isUndeadType below): forced max
  // morale (never routs), never tires, no officers or XP, softer HP, slower
  // on foot, light bodies, cut up by blades and arrows.
  skeleton: {
    id: 'skeleton',
    displayName: 'Skeleton',
    undead: true,
    damageMultiplier: 1.0,
    moveSpeedMultiplier: 1.0,
    unitSizeMultiplier: 1.0,
    hpMultiplier: 1.0,
    maxMoraleMultiplier: 1.0,
    fatigueDrainMultiplier: 1.0,
    incomingDamageMultipliers: {},
    properties: [Property.UNDEAD]
  },

  // Animated (experimental, see AnimatorConfig.js): raised skeletons bound to
  // necromancer Animators. Undead for the damage tables and the body model,
  // but NOT for morale: Animators rout like living men (the skeletons do not,
  // they fall with their unit's rout). Sim reads `animated` for that split.
  animated: {
    id: 'animated',
    displayName: 'Animated',
    undead: true,
    animated: true,
    damageMultiplier: 1.0,
    moveSpeedMultiplier: 1.0,
    unitSizeMultiplier: 1.0,
    hpMultiplier: 1.0,
    maxMoraleMultiplier: 1.0,
    fatigueDrainMultiplier: 1.0,
    incomingDamageMultipliers: {},
    properties: [Property.UNDEAD]
  },

  goblin: {
    id: 'goblin',
    displayName: 'Goblin',

    // Lower damage per soldier. A goblin unit has twice as many bodies
    // (unitSizeMultiplier 2.0), so per-UNIT output is 2 * 0.6 = 1.2x a
    // human unit — a swarm that is dangerous collectively while each
    // individual goblin hits softer. Tune down to 0.5 for an exactly even
    // per-unit damage trade; tune up to make the swarm more threatening.
    damageMultiplier: 0.6,

    // No move-speed penalty. The original goblin design slowed the race
    // on the theory that a swarm should not also be fast; in playtest
    // that stacked with the shield and spear penalties and left goblins
    // unable to reach a fight before it was decided. Slender and quick
    // reads better than small and slow. Stacks on top of equipment
    // penalties the unit type already carries, same as before.
    moveSpeedMultiplier: 1.0,

    // Fragile bodies: 30% less HP than the same unit type at human
    // proportions. Combined with 2x unit size, a goblin unit is a mass
    // of cheap bodies — each dies quickly, the swarm endures. Tune down
    // toward 0.6 for a glassier swarm; tune up toward 0.9 for one that
    // survives a charge.
    hpMultiplier: 0.7,

    // Lower morale ceiling: 70% of the standard maximum. A goblin soldier
    // starts at this value, not 100, and routs earlier under pressure.
    // Tune down toward 0.5 for a race that breaks on first contact;
    // tune up toward 0.9 for one that stands about as long as a human.
    maxMoraleMultiplier: 0.7,

    // Tires faster: 1.5x fatigue drain per action. Swings and blocks
    // cost half again as much of the fatigue bar as a human's do, so a
    // prolonged melee degrades goblins faster — the same "cheap bodies"
    // identity as the HP cut, expressed as time-to-exhaustion rather
    // than time-to-death. Regen is unchanged.
    fatigueDrainMultiplier: 1.5,

    // Twice the soldiers per unit. Read by FormationFactory.createGridUnit
    // — see that method for how rows/cols are expanded.
    unitSizeMultiplier: 2.0,

    // 25% less damage from long spears (short spears are unaffected). At
    // 0.75 a human spear needs 4 frontal hits on a basic goblin, not 3;
    // 0.9 rarely changed the hit count. Other weapon types default to 1.0 —
    // the incoming-damage table is a spot modifier, not a full armour
    // profile. A goblin cavalry added later will still take the cavalry
    // category modifier (DefenderCategoryDamageModifiers.cavalry) on top
    // of this, because race and category are separate layers.
    incomingDamageMultipliers: {
      spear: 0.75
    },

    // Qualitative trait flags. See Properties.js for the concept and the
    // list of consumers. A goblin is a dirty, expendable fighter: it
    // does its damage from the flank and the rear, and its rout does not
    // spread panic through the rest of the army.
    properties: [
      Property.DIRTY_FIGHTING,
      Property.EXPENDABLE,
      Property.FAST_TIRING,
      Property.SELFISH_ROUT
    ],

    // DIRTY_FIGHTING numeric tuning. Read by CombatResolutionSystem
    // immediately after the standard flank multiplier is applied, so a
    // goblin's flank strike stacks this bonus on top of the side/rear
    // multiplier, and a goblin's frontal strike stacks this penalty on
    // top of its base damage.
    //
    // Deliberately gated on the property: the numbers only take effect if
    // the race declares Property.DIRTY_FIGHTING above.
    dirtyFighting: {
      // Bonus when the hit lands in the side or rear arc. Multiplies on
      // top of CombatConfig.flank.sideDamageMult (1.25) and
      // rearDamageMult (1.5).
      flankDamageMult: 1.5,
      // Penalty when the hit lands in the frontal arc — the price of the
      // flank bonus, and the mechanical reason a goblin cannot win a
      // straight push against a formed line.
      frontalDamageMult: 0.75
    },

    // FAST_TIRING numeric tuning. Read by UnitPower._staminaDurabilityMultiplier
    // as a flat multiplier on the final power total. Deliberately gated
    // on the property: the value only takes effect if the race declares
    // Property.FAST_TIRING above, matching the DIRTY_FIGHTING contract.
    //
    // This does NOT change the sim. The sim already drains a goblin at
    // fatigueDrainMultiplier (1.5) per action, walking tick, and volley;
    // that is the real effect. This number is the SCORING-SIDE estimate
    // of that effect's cumulative cost over a battle — the answer to
    // "given that a goblin unit will be measurably more tired than an
    // equivalent human unit by mid-battle, how much is its sustained
    // combat value actually reduced?"
    //
    // 0.92 = an 8% reduction on the final power score. This makes the
    // AI and the preview cards treat a goblin unit as roughly 92% of
    // what its raw stats suggest — a modest, defensible correction.
    // Raise toward 1.0 for a subtler penalty (0.97 reads as barely
    // there); lower toward 0.85 for a strong signal that goblins are a
    // short-fight race. Tune here, not in UnitPower — the constant in
    // that file is only a fallback.
    fastTiring: {
      powerMultiplier: 0.92
    }
  },

  // Chargob race: the savage beasts of the chargob unit. Heavy bite
  // (the 'bite' weapon's 9 damage x 1.8), full HP, no morale properties,
  // and a weakness to every kind of spear.
  chargob: {
    id: 'chargob',
    displayName: 'Chargob',
    damageMultiplier: 1.8,
    moveSpeedMultiplier: 1.0,
    hpMultiplier: 1.0,
    maxMoraleMultiplier: 1.0,
    fatigueDrainMultiplier: 1.0,
    unitSizeMultiplier: 1.0,
    incomingDamageMultipliers: {
      spear: 1.5,
      shortSpear: 1.5
    },
    properties: [Property.SELFISH_ROUT]
  },

  // Hobgoblin race. Extracted from the previous "hobgoblinSwordsman
  // tagged as goblin with per-type overrides" pattern. Bodyguards of
  // the Goblin Warlord, plus any future hobgoblin type, use this
  // record. Values reflect the effective stats the hobgoblin type
  // currently produces, with three deliberate changes:
  //   - hpMultiplier 0.9 (was effectively 42 via baseHp 60 × 0.7;
  //     now baseHp 42 × 0.9 = 37.8 → 38)
  //   - maxMoraleMultiplier 1.2 (was inheriting 0.7)
  //   - unitSizeMultiplier 0.9 (was inheriting 2.0)
  hobgoblin: {
    id: 'hobgoblin',
    displayName: 'Hobgoblin',
    damageMultiplier: 0.6,
    moveSpeedMultiplier: 1.0,
    hpMultiplier: 0.9,
    maxMoraleMultiplier: 1.2,
    fatigueDrainMultiplier: 1.0,
    unitSizeMultiplier: 0.9,
    incomingDamageMultipliers: {},
    properties: [Property.DIRTY_FIGHTING],
    dirtyFighting: {
      flankDamageMult: 1.5,
      frontalDamageMult: 0.75
    }
  },

  // Elf, dwarf and orc: Custom Battle / multiplayer races (never in the
  // campaign; their unit types carry campaign*Available: false). They have
  // their own army race entry (UnitFamilies.ARMY_RACES) and their own body
  // look (render/mesh/RaceBodies.js, bodyVariant === race id). Mostly plain
  // numbers: the identity is in the stats (orcs also have LAST_STAND). None
  // has SELFISH_ROUT: their units rout and rally as one body.
  //
  // Elf: quick, very steady and frail; tires slowly. Unit size as hobgoblins.
  elf: {
    id: 'elf',
    displayName: 'Elf',
    damageMultiplier: 1.0,
    moveSpeedMultiplier: 1.12,
    hpMultiplier: 0.7,
    maxMoraleMultiplier: 1.3,
    fatigueDrainMultiplier: 0.75,
    unitSizeMultiplier: 0.9,
    incomingDamageMultipliers: {},
    properties: []
  },

  // Dwarf: short, slow and very hard to kill. Mail and plate turn arrows
  // aside and blunt blades and spears; the army fields fewer soldiers.
  dwarf: {
    id: 'dwarf',
    displayName: 'Dwarf',
    damageMultiplier: 1.05,
    moveSpeedMultiplier: 0.85,
    hpMultiplier: 1.3,
    maxMoraleMultiplier: 1.3,
    fatigueDrainMultiplier: 0.9,
    unitSizeMultiplier: 0.8,
    incomingDamageMultipliers: {
      bow: 0.7,
      crossbow: 0.8,
      sword: 0.9,
      spear: 0.9,
      shortSpear: 0.9
    },
    properties: [],

    // Dwarven shields are heavier and better braced: 50% more shield HP
    // before breaking, and 20% better melee block odds (Soldier.js /
    // ShieldBlockCalculator). The melee-only bonus does not apply to
    // arrows — dwarf arrow resistance already lives in
    // incomingDamageMultipliers.bow above.
    shieldHpMultiplier: 1.5,
    meleeBlockMultiplier: 1.2
  },

  // Orc: huge, strong and brittle in spirit. Hits very hard and soaks a lot,
  // but runs slowly (runSpeedMult on the types), tires fast and breaks sooner
  // than a human line. Few bodies per unit.
  orc: {
    id: 'orc',
    displayName: 'Orc',
    damageMultiplier: 1.3,
    moveSpeedMultiplier: 0.9,
    hpMultiplier: 1.65,
    maxMoraleMultiplier: 0.8,
    fatigueDrainMultiplier: 1.3,
    unitSizeMultiplier: 0.8,
    incomingDamageMultipliers: {},
    properties: [Property.LAST_STAND],
    // Scoring only (UnitPower): orc armies beat humans worth far more points
    // than the stats alone suggest. Measured in mixed army battles.
    powerScale: 1.6
  },

  // Troll: huge, very hard to kill, and wounds close by themselves
  // (REGENERATION: 5% of max HP every 2 s). Adults, juveniles and younglings
  // differ by baseHp on the types.
  troll: {
    id: 'troll',
    displayName: 'Troll',
    damageMultiplier: 1.0,
    moveSpeedMultiplier: 0.95,
    hpMultiplier: 1.8,
    maxMoraleMultiplier: 1.1,
    fatigueDrainMultiplier: 0.8,
    unitSizeMultiplier: 1.0,
    incomingDamageMultipliers: {},
    properties: [Property.REGENERATION],
    regeneration: { fraction: 0.05, seconds: 2 }
  },

  // Blank champion race. All multipliers 1.0, no properties. A soldier
  // with this race takes no race-derived modifiers. Actual champion
  // stats live on the per-champion race record below (or on per-soldier
  // overrides), not here. This record exists as a category marker — so
  // code can recognise "this soldier ignores race modifiers" cleanly,
  // without a dedicated "isChampion" branch everywhere.
  champion: {
    id: 'champion',
    displayName: 'Champion',
    damageMultiplier: 1.0,
    moveSpeedMultiplier: 1.0,
    hpMultiplier: 1.0,
    maxMoraleMultiplier: 1.0,
    fatigueDrainMultiplier: 1.0,
    unitSizeMultiplier: 1.0,
    incomingDamageMultipliers: {},
    properties: []
  },

  // Goblin Warlord champion. Extends the blank champion race with the
  // Warlord's hand-set stats. nominalRace is a dormant tag — used only
  // by future code that wants to know the Warlord is "nominally a
  // goblin" (e.g. a weapon that damages goblins differently). No
  // current code reads it.
  //
  // Stats (all manual, no inheritance from goblin race):
  //   damageMultiplier 0.6       — preserves current Warlord damage
  //   maxMoraleMultiplier 1.5    — human baseline (1.0) × 1.5
  //   hpMultiplier 1.0           — champion-blank default; actual HP
  //                                supplied by championHp override on
  //                                ChampionConfig (126)
  //   fatigueDrainMultiplier 1.0 — preserves current rate
  //   incomingDamageMultipliers { spear: 0.75 } — goblin spear resist
  //   properties [DIRTY_FIGHTING] — personal effect
  //   dirtyFighting { flank 1.5, frontal 0.75 } — same as goblin
  goblin_warlord_champion: {
    id: 'goblin_warlord_champion',
    displayName: 'Goblin Warlord (Champion)',
    damageMultiplier: 0.6,
    moveSpeedMultiplier: 1.0,
    hpMultiplier: 1.0,
    maxMoraleMultiplier: 1.5,
    fatigueDrainMultiplier: 1.0,
    unitSizeMultiplier: 1.0,
    incomingDamageMultipliers: {
      spear: 0.75
    },
    properties: [Property.DIRTY_FIGHTING],
    dirtyFighting: {
      flankDamageMult: 1.5,
      frontalDamageMult: 0.75
    },
    nominalRace: 'goblin'
  }
};

export const DEFAULT_RACE = 'human';

// Resolve a race record by id. Missing / unknown ids fall back to the
// default race — the same defensive convention UnitClasses.js uses for a
// missing unitTypeDef. Every code path that reads a race should go through
// this (or raceOf) rather than indexing Races directly, so a new unit
// type that forgets to declare a race still works.
export function getRace(raceId) {
  if (!raceId) return Races[DEFAULT_RACE];
  return Races[raceId] || Races[DEFAULT_RACE];
}

// Resolve the race record for a UnitType. Defensive: a missing type or a
// type with no `race` field is treated as the default race.
export function raceOf(unitTypeDef) {
  if (!unitTypeDef) return Races[DEFAULT_RACE];
  const race = getRace(unitTypeDef.race);
  return unitTypeDef.raceModifiers ? modifiedRace(unitTypeDef, race) : race;
}

// A type with raceModifiers ({ damageMult, hpMult, maxMoraleAdd }) reads its
// own adjusted copy of the race record. Cached: type defs never change.
const modifiedRaces = new WeakMap();

function modifiedRace(unitTypeDef, race) {
  let derived = modifiedRaces.get(unitTypeDef);
  if (!derived) {
    const m = unitTypeDef.raceModifiers;
    derived = {
      ...race,
      damageMultiplier: race.damageMultiplier * (m.damageMult ?? 1),
      hpMultiplier: race.hpMultiplier * (m.hpMult ?? 1),
      maxMoraleMultiplier: race.maxMoraleMultiplier + (m.maxMoraleAdd ?? 0)
    };
    modifiedRaces.set(unitTypeDef, derived);
  }
  return derived;
}

// True when the unit type belongs to an undead race (today only 'skeleton').
// The one place that answers "is this soldier a skeleton": Soldier and Unit
// derive their `isUndead` from it, nothing passes the flag around any more.
export function isUndeadType(unitTypeDef) {
  // An Animator (necromancer of the Animated race) is a living man in a robe.
  if (unitTypeDef && unitTypeDef.animator === true) return false;
  return raceOf(unitTypeDef).undead === true;
}

// True when the race of `unitTypeDef` carries the given Property (see
// Properties.js). A missing unitTypeDef, a race with no `properties` list,
// or a list without the queried id all read as false rather than throwing —
// the same defensive contract getRace / raceOf already use, so a new unit
// type that forgets to declare a race still works.
//
// Callers should use this rather than reading raceOf(...).properties
// directly, so a future change to how properties are stored stays a
// single-site change.
export function raceHasProperty(unitTypeDef, property) {
  // Per-type exclusion. A race declares its properties once (see Races
  // above), but a specific unit type of that race may opt out of a
  // property that has no meaning for it — the canonical case is a
  // goblin archer, which inherits DIRTY_FIGHTING from the goblin race
  // entry but has no melee flank to fight dirty from. Declared as data
  // on the unit type (UnitTypes.js) rather than hardcoded here, so this
  // helper stays property-agnostic and future exclusions need no code
  // change.
  if (unitTypeDef && Array.isArray(unitTypeDef.excludesProperties)
      && unitTypeDef.excludesProperties.includes(property)) {
    return false;
  }
  // Per-type ADDITION. The symmetric half of excludesProperties: a unit
  // type may carry a property its race does not. The canonical case is
  // the goblin slave, which inherits the goblin race's FAST_TIRING,
  // EXCLUDES the race's EXPENDABLE and DIRTY_FIGHTING, and ADDS the
  // stronger WORTHLESS property that applies only to it. A slave rout
  // must generate ZERO panic in any observer, which the race's
  // EXPENDABLE alone cannot deliver (expendables half-panic other
  // expendables) — so EXPENDABLE is excluded entirely rather than left
  // to be superseded at detection time. See UnitTypes.goblinSlave for
  // the declared property set.
  //
  // Checked AFTER exclusions so a type cannot both add and exclude the
  // same property — exclusion wins, matching the existing contract.
  // Checked BEFORE the race fallback so a type that adds a property its
  // race also carries is short-circuited rather than double-resolved.
  if (unitTypeDef && Array.isArray(unitTypeDef.extraProperties)
      && unitTypeDef.extraProperties.includes(property)) {
    return true;
  }
  const race = raceOf(unitTypeDef);
  return Array.isArray(race.properties) && race.properties.includes(property);
}

// Soldier-aware race resolution. A soldier may carry its own `race` field,
// set at construction from the unit type and (for the champion soldier of
// the champion's retinue) re-assigned to the champion's own race record by
// CampaignBattleBuilder.applyChampionToUnit. Falls back to
// raceOf(soldier.unitTypeDef) for every other soldier, so existing
// behaviour is preserved exactly when the override is not present.
export function raceOfSoldier(soldier) {
  if (!soldier) return Races[DEFAULT_RACE];
  const r = soldier.race;
  if (typeof r === 'string') return getRace(r);
  if (r && typeof r === 'object') return r;
  return raceOf(soldier.unitTypeDef);
}

// Soldier-aware property lookup. Combines the type's own extraProperties /
// excludesProperties lists with the soldier's own per-soldier lists (if
// any) and the resolved race's properties. Precedence, highest first:
//
//   1. Type-level excludesProperties — a "stamp" that applies to every
//      soldier of the type, regardless of that soldier's individual race.
//   2. Type-level extraProperties — same stamp, additive.
//   3. Soldier-level excludesProperties — per-soldier opt-out.
//   4. Soldier-level extraProperties — per-soldier addition.
//   5. Race properties (via raceOfSoldier).
//
// On a soldier without its own extra/exclude fields, this returns the same
// answer as raceHasProperty(soldier.unitTypeDef, p) — the two are
// deliberately interchangeable in that case.
export function soldierHasProperty(soldier, property) {
  if (!soldier) return false;
  const typeDef = soldier.unitTypeDef;
  if (typeDef && Array.isArray(typeDef.excludesProperties)
      && typeDef.excludesProperties.includes(property)) {
    return false;
  }
  if (typeDef && Array.isArray(typeDef.extraProperties)
      && typeDef.extraProperties.includes(property)) {
    return true;
  }
  if (Array.isArray(soldier.excludesProperties)
      && soldier.excludesProperties.includes(property)) {
    return false;
  }
  if (Array.isArray(soldier.extraProperties)
      && soldier.extraProperties.includes(property)) {
    return true;
  }
  const race = raceOfSoldier(soldier);
  return Array.isArray(race.properties) && race.properties.includes(property);
}