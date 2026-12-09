// ===== UnitTypes.js =====
// ===== UnitTypes.js =====
// Data-driven unit definitions. New units/variants are new entries here.
//
// unitClasses tags each type with the AI-facing class(es) it belongs to —
// see UnitClasses.js. The AI reasons about classes ("send the cavalry",
// "screen the ranged units") rather than concrete type ids, so a new
// cavalry-class unit (horse archer, cataphract) slots into existing AI
// behaviors without AI changes. A type may belong to more than one class —
// a horse archer would be ['cavalry', 'ranged'].
//
// race tags each type with the physical body archetype it belongs to —
// see RaceConfig.js. Race drives cross-cutting physical modifiers
// (outgoing damage, move speed, incoming damage by weapon, unit size).
// Human is the default when the field is absent, but every entry below
// declares it explicitly so the pattern is obvious for the next race.
//
// isUndead marks a unit as skeleton-bodied at the UNIT level (whole formation),
// not per-soldier — set by FormationFactory, not randomly per soldier.
//
// bodyVariant is an optional override for the visual body model. When
// absent, bodyVariant is derived from race (skeleton for undead, goblin
// for race 'goblin', blob otherwise). Set it when a unit type should
// render with a body model that does not match its race — e.g. a
// hobgoblin, which shares the goblin RaceConfig entry's physical
// modifiers (race: 'goblin') but renders with the armored hobgoblin
// body model (bodyVariant: 'hobgoblin'). Race drives sim mechanics;
// bodyVariant drives the render-only mesh selection. See Soldier.js
// for the resolution order.
//
// Shieldless variants share every stat with their base unit except
// hasShield/shieldSide and helmetType, which withoutShield() overrides. Because
// all damage / behaviour tables are keyed on weapon type and class
// membership, the variants automatically inherit the correct matchup
// behaviour — a shieldless spearman still gets the spear-vs-cavalry bonus,
// still braces, still punishes a frontal sword attack.
//
// helmetType is a data field, consumed by HelmetFactory (see
// src/render/HelmetFactory.js) — each human unit type gets a distinct
// silhouette. Skeletons ignore helmetType entirely; createSkeletonBody builds
// a skull head directly. There are no goblin-specific meshes yet, so the
// goblin types below reuse human helmet silhouettes.

import { UnitClass } from './UnitClasses.js';
import { Property } from './Properties.js';
import { CombatConfig } from './CombatConfig.js';
import { RunConfig } from './RunConfig.js';

// breakoffRange: world-units distance from the block's live march target
// (destination point for a move order, enemy unit center for an attack
// order) at which a soldier is released from formation-following and
// switches to individually walking/chasing its own personal target. Higher
// discipline holds the block together longer (short leash — stays formed
// until very close); lower discipline peels off earlier (long leash). See
// Unit._advanceMarch / Unit.update.
const spearman = {
  id: 'spearman',
  displayName: 'Long Spearman',
  race: 'human',
  baseHp: 40,
  baseMoveSpeed: 1.2,
  mass: 1.0,
  weaponType: 'spear',
  raisesPolearmOnTurn: true,
  hasShield: true,
  shieldSide: 'left',
  spriteColor: '#c9a24b',
  discipline: 'normal',
  breakoffRange: 6.0,
  unitClasses: [UnitClass.SPEARMEN],
  helmetType: 'conicalHelm',
  // Player-facing tactical note. Rendered verbatim in the UnitInfoPanel's
  // Notes section. Race-agnostic by design — a goblin spearman and a
  // skeleton spearman share the same tactical summary, because the
  // mechanics it describes are properties of the weapon and formation,
  // not the body. Race-specific behaviour lives in the Traits section
  // (dirty fighting, expendable, undead) which is derived from
  // RaceConfig and Properties, not from this field.
  description: 'Braces against charging cavalry to negate the charge and strike back hard. A directional fighter — poorly suited to melee that surrounds him on multiple sides.'
};

const swordsman = {
  id: 'swordsman',
  displayName: 'Swordsman',
  race: 'human',
  baseHp: 42,
  baseMoveSpeed: 1.25,
  mass: 1.0,
  weaponType: 'sword',
  hasShield: true,
  shieldSide: 'left',
  spriteColor: '#a8624b',
  discipline: 'normal',
  breakoffRange: 7.0,
  attackSpeedMultiplier: 1.2,
  unitClasses: [UnitClass.SWORDSMEN],
  helmetType: 'nasalHelm',
  // Player-facing tactical note. See spearman for the race-agnostic
  // contract — a goblin swordsman reads the same summary, with the
  // race-specific behaviour supplied by the Traits section instead.
  description: 'Fast attacks and devastating against skeletons — a flanking strike kills outright. A frontal attack on a braced spear wall wastes the speed advantage and deals reduced damage.'
};

const archer = {
  id: 'archer',
  displayName: 'Archer',
  race: 'human',
  baseHp: 28,
  baseMoveSpeed: 1.1,
  mass: 0.9,
  weaponType: 'bow',
  hasShield: false,
  shieldSide: null,
  spriteColor: '#5a8a4b',
  discipline: 'normal',
  breakoffRange: 10.0,
  unitClasses: [UnitClass.RANGED],
  helmetType: 'hood',
  // Scatter radius (world units) around the target unit's center for
  // each arrow this unit fires. Arrows land at a random point inside
  // this disc; wider = more misses and more stray friendly fire, tighter
  // = more concentrated volleys. Consumed by RangedCombatSystem when
  // picking each shot's target point, and by ProjectileSystem's collision
  // model for damage resolution. See CombatConfig.arrow.
  rangedAccuracy: 1.8,
  // Wide, shallow formation: 2 rows, however many columns that implies
  // for the deployed count. Archers want frontage to fire over, not
  // depth — a 3-deep block just means the back rank has no line of
  // sight. Consumed by FormationFactory.createUnitWithCount; the
  // grid-factory path (PlayableScenarios) passes rows/cols explicitly.
  preferredRows: 2,
  // Player-facing tactical note. See spearman for the race-agnostic
  // contract.
  description: 'Volleys from long range, effective against unshielded targets and skeletons. Helpless in melee and vulnerable to cavalry if left unscreened.'
};

const horsemen = {
  id: 'horsemen',
  displayName: 'Horsemen',
  race: 'human',
  baseHp: 55,
  baseMoveSpeed: 2.6,
  mass: 4.5,
  weaponType: 'lance',
  raisesPolearmOnTurn: true,
  hasShield: true,
  shieldSide: 'left',
  spriteColor: '#3a3a6e',
  discipline: 'high',
  breakoffRange: 3.0,
  unitClasses: [UnitClass.CAVALRY],
  collisionRadius: 0.5,
  formationSpacing: 1.2,
  helmetType: 'plumedHelm',
  // Cavalry trait: true horse cavalry, for combat purposes only — separate
  // from unitClasses CAVALRY (the AI's tactical tag) and from mounted:true
  // (orc chargob rider, hobgoblin beast rider are mounted but not this).
  // CombatResolutionSystem reads it to apply the spear wall's anti-cavalry
  // damage bonus (SpearWallConfig.wallVsCavalry). elfHorsemen inherits it
  // via the base spread in customRaceOf.
  cavalry: true,
  // Also physically large (DefenderCategoryDamageModifiers.large) — a
  // horse-and-rider is bulky independently of the cavalry trait above;
  // the two stack (large bonus + cavalry-trait bonus).
  isLarge: true,
  // Player-facing tactical note. See spearman for the race-agnostic
  // contract.
  description: 'Heavy cavalry, devastating on the charge against unbraced infantry. A braced spear wall will kill them instead. Best used to flank a pinned line, hunt routers, or run down exposed archers.'
};

function withoutShield(base, id, displayName, helmetType) {
  return {
    ...base,
    id,
    displayName,
    hasShield: false,
    shieldSide: null,
    helmetType
  };
}

// Goblin counterpart helper. Produces a copy of `base` tagged with the
// goblin race. Every race-specific physical stat (outgoing damage, move
// speed, incoming damage, unit size) lives in RaceConfig.js and is applied
// by the sim at the point of use — it is NOT redeclared here. Adding a
// goblin counterpart to any existing type is one call to this helper.
//
// The goblin-green spriteColor is a placeholder for a future renderer
// change that reads spriteColor; the live soldier model currently uses
// the team colour for the body, so it has no visible effect yet.
// Goblins are lighter than the human archetype they mirror, and lighter
// than a skeleton body of the same type. Mass scales linearly with bulk,
// so this single multiplier feeds knockback distance, melee shove, and
// charge-resolution in CombatResolutionSystem without any per-unit
// override. Applied here rather than in RaceConfig because mass is not a
// race-layer field in this codebase — RaceConfig carries damage, speed,
// HP, morale, fatigue and unit size, but not mass. Skeleton mass is set
// the same way, by CombatConfig.skeleton.massMult (0.6), so goblins at
// 0.5 deliberately come in below skeletons: a goblin gets thrown further
// by the same cavalry impact than a skeleton would. Callers can still
// override mass explicitly through the `overrides` arg — that spread
// runs last and wins.
const GOBLIN_MASS_MULTIPLIER = 0.5;

function goblinOf(base, id, displayName, overrides = {}) {
  return {
    ...base,
    id,
    displayName,
    race: 'goblin',
    mass: (base.mass ?? 1.0) * GOBLIN_MASS_MULTIPLIER,
    spriteColor: '#6a8a3a',
    ...overrides
  };
}

// Goblin counterparts are declared as standalone consts, same as the human
// bases above, so a derived variant can reference its base by variable name.
// (An object-literal property is NOT a variable in scope — referencing a
// sibling property key inside the same literal throws ReferenceError.)
//
// displayName is RACE-AGNOSTIC and matches the human base exactly. Race is
// carried by the `race` field ('goblin') and any consumer that wants to
// show the race in a label prepends it — a "Swordsman" with race 'goblin'
// reads as "Goblin Swordsman" in the UI, and the same entry at race
// 'human' reads as "Human Swordsman". Hard-coding "Goblin" into displayName
// would double up the prefix in any display layer that also prepends race.
const goblinSwordsman = goblinOf(swordsman, 'goblinSwordsman', 'Swordsman', {
  discipline: 'low'
});

// Derived from goblinSwordsman, not from swordsmanNoShield, to mirror the
// human pattern (swordsmanNoShield is derived from swordsman). Race and
// all race-side modifiers propagate from the shielded goblin entry, so a
// future stat change to goblinSwordsman flows to both variants.
const goblinSwordsmanNoShield = withoutShield(
  goblinSwordsman,
  'goblinSwordsmanNoShield',
  'Swordsman (No Shield)',
  'bandedHelm'
);

// Goblin spearman. Same weapon mechanics as the human spearman — the race
// layer supplies the fragility (hpMultiplier 0.7), swarm size
// (unitSizeMultiplier 2.0), morale ceiling (0.7), and fatigue drain
// (1.5x). A goblin spear unit therefore braces against cavalry, punishes
// frontal sword attacks, and takes the spear-vs-cavalry bonus through the
// same tables the human one does. No new combat code; the type is pure
// data, exactly as the design intends.
//
// No-shield variant mirrors the goblin sword pattern: derived from the
// shielded entry so race and all race-side modifiers propagate together.
// Goblin slave. A goblin swordsman stripped to the bone: no shield, no
// issued gear beyond a club, half the base HP, and — mechanically — no
// BLADE bonuses (see noSwordSpecialistBonuses below: no skeleton-
// shatter, no flanking instant-kill on the undead). It KEEPS the
// goblin race's DIRTY_FIGHTING instinct: extra damage from the side
// and rear, less from the front, exactly as a goblin swordsman. The
// slave's tactical identity is a cheap flanker whose collapse spreads
// no panic — not a straight downgrade of the swordsman.
//
// Excludes the goblin race's EXPENDABLE property in favour of the
// stronger WORTHLESS — a slave's rout must not spread panic to ANY
// observer, including other expendables, which EXPENDABLE alone
// cannot deliver (expendables half-panic other expendables).
//
// Properties summary:
//   - DIRTY_FIGHTING kept (real combat strength on a flank).
//   - EXPENDABLE excluded (superseded by WORTHLESS below).
//   - FAST_TIRING kept (scoring-side penalty — the slave still reads
//     below its already-poor stats).
//   - WORTHLESS added (per-type; see Property.WORTHLESS).
//
// weaponType is 'sword' so the sim uses the crude-sword combat tables
// and the sword-arm swing animation; WeaponViewFactory routes
// bodyVariant === 'goblinSlave' to the club mesh (see ClubBuilder.js).
//
// bodyVariant 'goblinSlave' is the render-only selector for the
// collar-and-loincloth slave body model. See GoblinSlaveBodyBuilder.js.
// WIP (user editing 2026-12-09): club/goblin slave mechanics are mid-change.
// Re-read this file before touching anything club- or goblinSlave-related.
const goblinSlave = {
  ...goblinSwordsman,
  id: 'goblinSlave',
  displayName: 'Slave',
  // Half the base HP of the swordsman this is derived from → 21 base,
  // then the goblin race multiplier 0.7 gives ~15 effective HP — half
  // the goblin swordsman's ~29. Using the parent's field rather than a
  // literal keeps the "half a swordsman" contract intact if the human
  // swordsman's base HP is ever retuned.
  baseHp: swordsman.baseHp / 2,
  // "No bonuses." The swordsman's 1.2× attack speed is the class's
  // defining mechanical advantage — a slave carrying a club gets the
  // baseline cadence, not the swordsman's. Explicit 1.0 (rather than
  // deleting the field) so the intent is legible against the parent.
  attackSpeedMultiplier: 1.0,
  hasShield: false,
  shieldSide: null,
  // No issued headgear. The slave body builder ignores helmetType
  // entirely; setting it to null makes that explicit and prevents a
  // future UI skin from inheriting a helmet the slave does not wear.
  helmetType: null,
  bodyVariant: 'goblinSlave',
  // Campaign enemies may field slaves; the player never gets them as
  // rewards, initial picks or shop stock. Absent means available.
  campaignPlayerAvailable: false,
  // Campaign pools skip types with this set to false. Absent means available.
  campaignAvailable: false,
  // The club uses the sword's weaponType (see the block comment above
  // this entry — the sim's sword combat tables drive the swing, and the
  // render layer substitutes the club mesh). But a club is not a
  // BLADE, and the sword's two signature mechanical bonuses both come
  // from the blade: the instant kill on a flanking strike against an
  // undead defender, and the ×1.5 skeleton damage bonus. Neither makes
  // sense for a blunt weapon, and neither is what a slave is for.
  //
  // This flag strips exactly those two branches in
  // CombatResolutionSystem._resolveAttack. Everything else is
  // unaffected:
  //   - the frontal-vs-spearman × 1/3 penalty STILL applies (a club
  //     is still a bad answer to a spear wall),
  //   - the standard flank multipliers × 1.25 / × 1.5 STILL apply
  //     (they are weapon-agnostic — every weapon that flanks gets
  //     them, and stripping them here would be a different rule),
  //   - DIRTY_FIGHTING bonuses and maluses are untouched — the slave
  //     CARRIES that property (see excludesProperties below, which
  //     lists only EXPENDABLE), so its club strikes get the goblin
  //     race's ×1.5 flank bonus and take the ×0.75 frontal penalty
  //     exactly as a goblin swordsman's sword strikes do. The
  //     noSwordSpecialistBonuses flag strips BLADE abilities, not
  //     dirty-fighting instincts.
  //   - the to-hit roll, damage amount, and swing cadence are
  //     unchanged (the club is "a sword with a different mesh" for
  //     those).
  noSwordSpecialistBonuses: true,
  // Club numbers (CombatConfig.WeaponMatchup.club) instead of the sword's.
  weaponMatchupKey: 'club',
  // Exactly one lieutenant (skull pole in the free hand), whatever the level.
  singleLieutenant: true,
  // Overrides the swordsman description inherited via goblinSwordsman.
  // Overrides the swordsman description inherited via goblinSwordsman.
  // The player-facing read of the type's combat identity: low HP, low
  // morale, and a specific, punishing weakness to a frontal spearwall
  // (the ×1/3 frontal-vs-spearman damage penalty applies to the club
  // exactly as it does to a sword). The richer detail — no blade
  // bonuses, dirty-fighting bonuses/maluses, silent outward rout,
  // hard inward panic — lives in the Traits and Combat sections, not
  // duplicated here.
  description: 'Low health and morale — a body to fill a gap, not to win a fight. Especially bad against frontal spearmen.',
  // WORTHLESS is a per-type ADDITION on top of the goblin race's
  // properties, and REPLACES the race's EXPENDABLE (excluded below).
  // Semantics — see Property.WORTHLESS and MoraleSystem: a routing
  // slave generates ZERO panic in ANY observer, including other
  // worthless units. EXPENDABLE alone would half-panic other
  // expendables and still inflict the adjacent-wipe shock; WORTHLESS
  // suppresses both, so dropping EXPENDABLE from this unit is a
  // clarity change on the OUTGOING side — WORTHLESS was already
  // winning at both detection sites.
  //
  // Note on the INCOMING side: the slave's WORTHLESS property does not
  // shield it from other units' panic — it AMPLIFIES it. MoraleSystem
  // splits observers of an expendable rout three ways: worthless
  // takes the FULL penalty, expendable takes half, everyone else
  // takes zero. So a slave watching a neighbouring goblin break is
  // panicked MORE than the goblin's own expendable comrades would be,
  // and far more than a human line watching the same rout (which
  // takes zero). Worthlessness is silence OUTWARD, not numbness
  // INWARD. See MoraleSystem._updateSoldier and Property.WORTHLESS.
  //
  // DIRTY_FIGHTING and FAST_TIRING are both inherited and kept.
  // DIRTY_FIGHTING is what makes a slave useful on a flank: extra
  // damage from the side and rear, less from the front, identical to
  // a goblin swordsman (RaceConfig.goblin.dirtyFighting). FAST_TIRING
  // is a scoring-side penalty, not a bonus, and removing it would
  // make the slave score HIGHER than its already-poor stats suggest.
  extraProperties: [Property.WORTHLESS],
  excludesProperties: [Property.EXPENDABLE],
};

const goblinSpearman = goblinOf(spearman, 'goblinSpearman', 'Long Spearman', {
  discipline: 'low'
});

const goblinSpearmanNoShield = withoutShield(
  goblinSpearman,
  'goblinSpearmanNoShield',
  'Long Spearman (No Shield)',
  'roundCap'
);

// Short spearman. Stats come from the swordsman minus its attack-speed
// bonus. weaponType 'shortSpear' is its OWN weapon: every system keyed on
// 'spear' (wall, brace, spear move/turn penalty, the isCavalry-class
// spear-vs-cavalry table, ChargeReadiness) ignores it. Its few special
// rules live in CombatResolutionSystem and CombatConfig.shortSpear. Class
// SWORDSMEN so the AI treats it as ordinary infantry. The tactical idea: a
// valid charge target for cavalry (no brace), but unconditionally deadly
// to anything carrying the Cavalry trait (UnitTypes.cavalry) — no speed
// gate, same multiplier as the long spear wall's anti-cavalry bonus.
const shortSpearman = {
  id: 'shortSpearman',
  displayName: 'Short Spearman',
  race: 'human',
  baseHp: 42,
  baseMoveSpeed: 1.25,
  mass: 1.0,
  weaponType: 'shortSpear',
  hasShield: true,
  shieldSide: 'left',
  spriteColor: '#c9a24b',
  discipline: 'normal',
  breakoffRange: 7.0,
  unitClasses: [UnitClass.SWORDSMEN],
  helmetType: 'nasalHelm',
  description: 'Cannot form a spear wall or brace, so charging cavalry rides him down. Deals bonus damage to cavalry unconditionally. Attacks slowly into a braced spear line.'
};

const shortSpearmanNoShield = withoutShield(
  shortSpearman,
  'shortSpearmanNoShield',
  'Short Spearman (No Shield)',
  'bandedHelm'
);

const goblinShortSpearman = goblinOf(shortSpearman, 'goblinShortSpearman', 'Short Spearman', {
  discipline: 'low'
});

const goblinShortSpearmanNoShield = withoutShield(
  goblinShortSpearman,
  'goblinShortSpearmanNoShield',
  'Short Spearman (No Shield)',
  'bandedHelm'
);

// Short-spear counterpart to goblinSlave, driven ahead of a troll clan the
// same way the swordsman slave is — same "no bonuses, no shield, half HP,
// WORTHLESS" contract, built from goblinShortSpearman instead of the
// swordsman so it keeps the short spear's own weapon rules (no wall/brace,
// anti-bogged-cavalry bonus). See goblinSlave above for the full rationale;
// not repeated here.
// WIP (user editing 2026-12-09): see goblinSlave's WIP note above.
const goblinSlaveShortSpearman = {
  ...goblinShortSpearman,
  id: 'goblinSlaveShortSpearman',
  displayName: 'Slave Spearman',
  baseHp: shortSpearman.baseHp / 2,
  hasShield: false,
  shieldSide: null,
  helmetType: null,
  bodyVariant: 'goblinSlave',
  singleLieutenant: true,
  campaignPlayerAvailable: false,
  campaignAvailable: false,
  description: 'Low health and morale — driven ahead with a short spear to soak the first blows.',
  extraProperties: [Property.WORTHLESS],
  excludesProperties: [Property.EXPENDABLE],
};

// Goblin archer. Short-ranged and loose by design: the race fields twice
// the bodies per unit, so each arrow is cheaper and lands wider, and the
// shorter range forces the swarm to close before it can shoot — the same
// "cheap bodies, real weaknesses" identity as the HP and morale cuts.
//
//   rangedAccuracy — scatter radius in world units around the target
//                    unit's centre. Higher = wider spread. Human archer
//                    is 1.8; 3.6 doubles the miss envelope and roughly
//                    doubles stray friendly-fire footprint.
//   rangedRange    — per-unit override of CombatConfig.rangedRange.
//                    Human archer's effective range is 21; 12 keeps the
//                    goblin archer well inside counter-battery distance
//                    and inside most enemy ranged range.
const goblinArcher = goblinOf(archer, 'goblinArcher', 'Archer', {
  discipline: 'low',
  rangedAccuracy: 3.6,
  rangedRange: 12.0,
  // DIRTY_FIGHTING is a melee-arc property — its numeric tuning
  // (RaceConfig.goblin.dirtyFighting) is applied only inside
  // CombatResolutionSystem._resolveAttack, after the flank/frontal
  // geometry split. Arrows resolve in ProjectileSystem, which never
  // reads the property, so an archer carrying the flag would be
  // advertised as having a melee-flank bonus it cannot use.
  //
  // Declared as a per-type exclusion rather than a change to the
  // goblin race entry, so goblin swordsmen and spearmen keep the
  // property and their existing flank damage. Honored centrally by
  // raceHasProperty (see RaceConfig.js), so the UI trait list and any
  // future consumer pick this up automatically.
  excludesProperties: [Property.DIRTY_FIGHTING]
});

// Elite goblins: veterans of the same stock. All of them have normal
// discipline, +10% damage and HP, and lose EXPENDABLE (their rout spreads
// panic normally). The race-side numbers go through raceModifiers (see
// RaceConfig.raceOf), so sim, price, score and UI read the same values.
const ELITE_MODIFIERS = { damageMult: 1.1, hpMult: 1.1 };

// Extra baseHp that comes out as +10 HP after goblin 0.7 x elite 1.1.
const ELITE_SPEAR_BASE_HP = 13;

function eliteOf(base, id, displayName, { excludes = [], modifiers = {}, ...overrides } = {}) {
  return {
    ...base,
    id,
    displayName,
    discipline: 'normal',
    bodyVariant: 'goblinElite',
    raceModifiers: { ...ELITE_MODIFIERS, ...modifiers },
    excludesProperties: [...(base.excludesProperties || []), Property.EXPENDABLE, ...excludes],
    ...overrides
  };
}

// Elite swordsman: does not tire fast, and runs 10% faster.
const eliteGoblinSwordsman = eliteOf(goblinSwordsman, 'eliteGoblinSwordsman', 'Elite Swordsman', {
  excludes: [Property.FAST_TIRING],
  fatigueDrainMultiplier: 1.0,
  runSpeedMult: RunConfig.infantryRunMult * 1.1,
  description: 'Veteran goblin swordsman. Hits and endures better than the rabble, holds formation, runs faster and does not tire early. His rout is not shrugged off by others.'
});

// Elite spearmen: +10 HP and +10 morale on top of the elite bonus. The long
// spear gives up dirty fighting (no frontal penalty, no flank bonus either);
// the short spear keeps it.
function eliteSpearOf(base, id, displayName, overrides) {
  return eliteOf(base, id, displayName, {
    modifiers: { maxMoraleAdd: 0.10 },
    baseHp: base.baseHp + ELITE_SPEAR_BASE_HP,
    ...overrides
  });
}

const eliteGoblinSpearman = eliteSpearOf(goblinSpearman, 'eliteGoblinSpearman', 'Elite Long Spearman', {
  excludes: [Property.DIRTY_FIGHTING],
  description: 'Veteran goblin spearman. Fights straight-up with no frontal penalty, and is tougher and steadier than the rabble.'
});
const eliteGoblinShortSpearman = eliteSpearOf(goblinShortSpearman, 'eliteGoblinShortSpearman', 'Elite Short Spearman', {
  description: 'Veteran goblin short spearman. Fights dirty: stronger on the flank and rear, weaker head-on. Tougher and steadier than the rabble.'
});

// Elite archer: full human bow range; scatter between the goblin 3.6 and the
// human 1.8.
const eliteGoblinArcher = eliteOf(goblinArcher, 'eliteGoblinArcher', 'Elite Archer', {
  rangedRange: CombatConfig.rangedRange,
  rangedAccuracy: 2.6,
  description: 'Veteran goblin archer. Shoots as far as a human, though less accurately, and holds formation.'
});

const eliteGoblinSwordsmanNoShield = withoutShield(
  eliteGoblinSwordsman, 'eliteGoblinSwordsmanNoShield', 'Elite Swordsman (No Shield)', 'bandedHelm');
const eliteGoblinSpearmanNoShield = withoutShield(
  eliteGoblinSpearman, 'eliteGoblinSpearmanNoShield', 'Elite Long Spearman (No Shield)', 'roundCap');
const eliteGoblinShortSpearmanNoShield = withoutShield(
  eliteGoblinShortSpearman, 'eliteGoblinShortSpearmanNoShield', 'Elite Short Spearman (No Shield)', 'bandedHelm');

// Goblin megabowman. A crew-served crossbow: two goblins per weapon, a
// CARRIER (rendered with the slave body) and a SHOOTER. Only a shooter with
// a living carrier nearby fires (see CrewPairing, RangedCombatSystem).
// `crew` marks the type as crew-served.
//
// weaponType stays 'bow' so melee, rendering and the bow animation are
// unchanged; `rangedWeaponType` swaps the PROJECTILE to the crossbow entry
// of WeaponMatchup. rangedCooldownTicks is the per-type draw time (the
// global value is 35); very slow by design.
//
// Not expendable: unlike other goblins its rout spreads panic normally.
// Discipline 'normal' keeps the 2-row shooter-front / carrier-back layout
// (low discipline would force 3+ rows).
const goblinMegabowman = goblinOf(archer, 'goblinMegabowman', 'Megabowman', {
  discipline: 'low',
  rangedWeaponType: 'crossbow',
  rangedRange: 45.0,
  rangedAccuracy: 5.5,
  rangedCooldownTicks: 90,
  preferredRows: 4,
  // Cell pitch of the crew formation (see CrewFormation).
  formationSpacing: 2.0,
  crew: { carrierBodyVariant: 'goblinSlave' },
  excludesProperties: [Property.DIRTY_FIGHTING, Property.EXPENDABLE],
  description: 'Crew-served crossbow, two goblins per weapon. Enormous range and heavy bolts, but slow and inaccurate. A weapon works only while both its shooter and its carrier live; without either the unit is useless.'
});

// Hobgoblin swordsman. A goblin body pushed toward the human template:
// full human mass, human-equivalent HP (60 × race hpMultiplier 0.7 = 42),
// high discipline, and none of the goblin race's soft weaknesses —
// no EXPENDABLE, no FAST_TIRING, no spear resistance, normal fatigue drain.
// Races as 'goblin' so the goblin RaceConfig modifiers (HP, morale,
// fatigue) apply, but renders with the hobgoblin body model via the
// bodyVariant override — see the file header for the race/bodyVariant
// split. Still fights dirty (DIRTY_FIGHTING is kept).
//
// Used by the Goblin Warlord champion's bodyguard unit.
const hobgoblinSwordsman = {
  ...swordsman,
  id: 'hobgoblinSwordsman',
  displayName: 'Hobgoblin Beast Rider',
  race: 'hobgoblin',
  bodyVariant: 'hobgoblin',
  campaignPlayerAvailable: false,

  // --- mount movement ---
  // The beast is faster than a foot soldier and slower than a horse.
  // Effective values after the shield penalty (×0.95): 2.185 sim units
  // vs. a shielded swordsman's 1.1875 and a horseman's 2.47. Fast enough
  // to close, not fast enough to outrun pursuit like real cavalry.
  //
  // Mass 3.0 is the beast's bulk — well above a foot soldier's 1.0, well
  // below a horseman's 4.5. Since the unit is NOT classed CAVALRY, the
  // charge path in CombatResolutionSystem never fires for it (that path
  // requires isCavalry), so the mass affects only the non-charge shove
  // and morale outnumbered math. It does NOT grant charge knockback.
  baseMoveSpeed: 2.3,
  mass: 3.0,

  discipline: 'high',
  spriteColor: '#6a8a3a',

  // --- mount ----------------------------------------------------------
  // The hobgoblin rides a BEAST but is NOT a CAVALRY-class unit. The AI
  // therefore treats it as ordinary shielded swordsmen — no flanker
  // behavior, no charge interaction, no anti-cavalry spear bonus against
  // it. `mounted: true` is the render-and-movement flag that tells the
  // composer to build a mount and the view to drive a trot cycle;
  // `mountType: 'beast'` selects the placeholder beast builder (see
  // BeastMountBuilder.js).
  //
  // The champion's retinue (goblinWarlordRetinue) spreads this entry, so
  // the champion rides a beast on the same mount path.
  //
  // Sim-side changes (mass 3.0, baseMoveSpeed 2.3, spear-counter tuning)
  // are NOT wired here. This is only the mount visual; the balance
  // changes are a separate pass.
  mounted: true,
  mountType: 'beast',
  // A mounted rider fights with the sword scythe, not the plain sword.
  scytheWeapon: true,

  // Formation spacing widened from the infantry default (0.7) to match
  // the horse's, since a beast's body is wider than a foot soldier's
  // footprint. Without this the mounts visibly interpenetrate in the
  // retinue's two-row formation.
  formationSpacing: 1.2,

  // Hobgoblins in the retinue share the swordsman's helmet silhouette so
  // they read as the same discipline tier at a glance.
  helmetType: 'nasalHelm',

  description: 'Disciplined swordsman on a war beast. Quicker and heavier than foot soldiers, but no charging cavalry. Fights dirty.',
};

// Hobgoblins on foot. Same weapons and rules as the human base types; the
// differences (damage, HP, morale, dirty fighting) come from the hobgoblin
// race record. Human mass, high discipline.
function hobgoblinOf(base, id, displayName, description) {
  return {
    ...base,
    id,
    displayName,
    race: 'hobgoblin',
    bodyVariant: 'hobgoblin',
    discipline: 'high',
    spriteColor: '#6a8a3a',
    // Campaign enemies field hobgoblins; the player is never offered them.
    campaignPlayerAvailable: false,
    description
  };
}

const hobgoblinWarrior = hobgoblinOf(swordsman, 'hobgoblinWarrior', 'Hobgoblin Swordsman',
  'Disciplined goblin-kin swordsman. Holds formation and morale well. Fights dirty: stronger on the flank, weaker head-on.');
const hobgoblinSpearman = hobgoblinOf(spearman, 'hobgoblinSpearman', 'Hobgoblin Long Spearman',
  'Disciplined spear wall that is slow to break. Fights dirty: stronger on the flank, weaker head-on.');
const hobgoblinShortSpearman = hobgoblinOf(shortSpearman, 'hobgoblinShortSpearman', 'Hobgoblin Short Spearman',
  'Steady line infantry, deadly to cavalry. Cannot brace. Fights dirty.');
// Handheld crossbow: heavy bolts, slow reload (same draw as the dwarf
// Thunderer), human range and aim. Bolts never read DIRTY_FIGHTING.
const hobgoblinArcher = {
  ...hobgoblinOf(archer, 'hobgoblinArcher', 'Hobgoblin Crossbowman',
    'Steady crossbowman with human range and aim. Slow to reload, but every bolt hits hard. Holds his ground longer than other shooters.'),
  rangedWeaponType: 'crossbow',
  rangedCooldownTicks: 80,
  excludesProperties: [Property.DIRTY_FIGHTING]
};

// The Goblin Warlord's personal unit. Mechanically identical to a
// hobgoblin swordsman — a distinct type only so the campaign battle
// builder can unambiguously identify the unit it must post-process into a
// champion unit (see CampaignBattleBuilder.buildChampionUnit).
//
// preferredRows: 2 puts the seven-soldier start into a compact 4-wide
// front rank and 3-wide back rank, so the champion reads as a surrounded
// commander rather than a figure at the end of a thin file. A one-row
// line looked right at four soldiers; at seven it stretches the retinue
// into an awkward width and leaves the champion exposed at one edge.
const goblinWarlordRetinue = {
  ...hobgoblinSwordsman,
  id: 'goblinWarlordRetinue',
  displayName: 'Hobgoblin Retinue',
  description: "The Warlord's beast-riding bodyguard.",
  preferredRows: 2,
  // Champion-specific body model. The campaign battle builder flags
  // soldiers[0] as isChampion (see CampaignBattleBuilder.buildChampionUnit);
  // Soldier.setChampion re-resolves that soldier's bodyVariant to this
  // value, so the champion renders as the Goblin Warlord while the rest
  // of the retinue keeps the hobgoblin body. Types without this field
  // render their champion with the same body as the rank and file.
  championBodyVariant: 'goblinWarlord',
  // AI-facing tag: this unit rides a beast and closes on slow
  // formations the way real cavalry does. It is not classed CAVALRY —
  // the sim's charge path, brace counters, and spear-vs-cavalry
  // damage table must NOT apply to it — but the AI's cavalry-vs-
  // cavalry cover checks should count it, so archers treat the
  // Warlord as a threat and the team's own cavalry treat it as a
  // viable intercept. Read only via isCavalryForAI (see UnitClasses).
  countsAsCavalry: true,
};

// Goblin hound handler. Carries a club (clubWeapon: club mesh on a sword
// combat profile, no blade bonuses). Owns `hounds.perHandler` hounds, which
// live in unit.companions (see HoundPack). Unlike other goblins it is NOT
// expendable.
const goblinHoundHandler = goblinOf(swordsman, 'goblinHoundHandler', 'Slickhound Handler', {
  discipline: 'low',
  hasShield: false,
  shieldSide: null,
  helmetType: 'roundCap',
  attackSpeedMultiplier: 1.0,
  clubWeapon: true,
  noSwordSpecialistBonuses: true,
  hounds: { typeId: 'goblinHound', perHandler: 2 },
  // Loose formation: room for the hounds between the handlers.
  formationSpacing: 3.0,
  excludesProperties: [Property.EXPENDABLE],
  description: 'Handlers with clubs and a pack of fast slickhounds. The slickhounds run ahead of the line; send them with an attack order and they run down the target on their own. Recall them while in range. If every handler dies the slickhounds go wild and bite anyone.'
});

// Goblin hound. A companion of a handler unit (never a roster unit).
// weaponType 'bite'; no morale (noMorale); `beast` makes TargetingSystem
// skip it (HoundSystem drives it). Rendered with the riderless-beast
// placeholder model until a hound model exists. Walks at the handlers' pace
// and RUNS (runSpeedMult 1.0 => baseMoveSpeed) only when sent or catching up.
const goblinHound = {
  id: 'goblinHound',
  displayName: 'Slickhound',
  race: 'goblin',
  baseHp: 24,
  baseMoveSpeed: 2.2,
  mass: 0.25,
  weaponType: 'bite',
  // Swords cut hounds down: x1.5 damage. A type table REPLACES the race's
  // (CombatResolutionSystem), so the goblin spear resist is repeated here.
  // UnitPower reads the same table, so the AI's power and matchup reads follow.
  incomingDamageMultipliers: { spear: 0.75, sword: 1.5 },
  // Never counts as a charge (no halved block chance, no slow charge turn
  // rate). Only heavy units such as the chargob keep charge impact.
  noChargeImpact: true,
  attackSpeedMultiplier: 1.3,
  hasShield: false,
  shieldSide: null,
  spriteColor: '#6a8a3a',
  discipline: 'low',
  breakoffRange: 6.0,
  unitClasses: [UnitClass.SWORDSMEN],
  helmetType: null,
  collisionRadius: 0.35,
  bodyVariant: 'riderlessBeast',
  mounted: true,
  // The hound model (HoundBuilder.createHoundBase) replaces the
  // pre-patch beast-mount placeholder. `mountType: 'hound'` is what
  // makes the composer route to that builder instead of the reptilian
  // boar (createBeastMount). Riderless body path is unchanged —
  // the hound model IS the entire visual.
  mountType: 'hound',
  runSpeedMult: 1.5,
  noMorale: true,
  beast: true,
  campaignPlayerAvailable: false,
  campaignAiAvailable: false,
  campaignAvailable: false,
  description: 'A fast, savage slickhound. Fights dirty and circles for flanks.'
};

// Chargob beast. A companion of the chargob unit (never a roster unit, see
// ChargobPack). Savage, heavy and slow: walks at the unit's pace, runs only
// when charging or catching up. Mass 3.5 (a charge throws and bowls over
// infantry), no morale, weak to spears (race 'chargob'). The riderless-beast
// model is a placeholder until a chargob model exists.
const goblinChargobBeast = {
  id: 'goblinChargobBeast',
  displayName: 'Chargob Beast',
  race: 'chargob',
  baseHp: 400,
  baseMoveSpeed: 1.4,
  mass: 3.5,
  weaponType: 'bite',
  attackSpeedMultiplier: 0.7,
  hasShield: false,
  shieldSide: null,
  spriteColor: '#6a8a3a',
  discipline: 'normal',
  breakoffRange: 6.0,
  unitClasses: [UnitClass.SWORDSMEN],
  helmetType: null,
  collisionRadius: 0.7,
  fatigueDrainMultiplier: 0.3,
  bodyVariant: 'riderlessBeast',
  mounted: true,
  mountType: 'chargob',
  runSpeedMult: 1.6,
  noMorale: true,
  chargobBeast: true,
  // Pierce Spearwall: not classed CAVALRY (no flanker role, no AI charge
  // readiness checks), but still interacts with SpearBrace's counter in
  // CombatResolutionSystem — at CombatConfig.brace.pierceCounterDamageMult
  // instead of the normal 1x. Unlike ordinary cavalry (which coin-flips
  // between stopping and swerving on a survived counter), a Pierce
  // Spearwall charger that survives always lands the charge in full.
  pierceSpearwall: true,
  // Physical bulk category (DefenderCategoryDamageModifiers.large), not an
  // AI classification — a chargob beast is huge regardless of its SWORDSMEN
  // unitClasses tag.
  isLarge: true,
  campaignPlayerAvailable: false,
  campaignAiAvailable: false,
  campaignAvailable: false,
  description: 'A huge, savage beast forced to fight by its handlers. Bites hard and slowly, and bowls over infantry when it runs. Weak to spears. A beast that charges never returns to the line.'
};

// Chargob (the roster unit): the HANDLERS. Short spears, no shield, they
// stand behind a line of beasts (one beast per `handlersPerBeast` handlers,
// see ChargobPack) and do not fight while a beast stands in the line.
// baseUnitSize is the base roster size (handlers), read by RosterScaling.
// Closed to the campaign until CampaignConfig has a size entry for it.
const goblinChargob = goblinOf(shortSpearman, 'goblinChargob', 'Chargob', {
  discipline: 'low',
  hasShield: false,
  shieldSide: null,
  helmetType: 'roundCap',
  baseUnitSize: 36,
  formationSpacing: 1.1,
  preferredRows: 4,
  chargob: { beastTypeId: 'goblinChargobBeast', handlersPerBeast: 3 },
  excludesProperties: [Property.EXPENDABLE],
  campaignPlayerAvailable: false,
  campaignAiAvailable: false,
  campaignAvailable: false,
  description: 'Handlers with short spears drive savage chargob beasts, one beast to every three handlers. The beasts fight in the front line while the handlers hold back; once the last beast is gone the handlers fall back. Order the handlers to goad beasts into a charge: three of them must prod a beast from behind for two seconds. A badly mauled beast may also break through on its own, and with too few handlers left the beasts break loose. Beasts are replaced in full after the battle.'
});

// EXPERIMENTAL chargob (sandbox test): a faster beast and catcher hounds.
// The beast RUNS (charge, strays) at 1.2x the goblin handlers' run speed; the
// goblins alone cannot catch such a stray, so the unit also fields one hound
// per three handlers (rounded up, see ChargobPack.attach) that run it down.
// Walk speed is the standard beast's, so the herd marches as before.
const GOBLIN_RUN_SPEED = goblinChargob.baseMoveSpeed * RunConfig.infantryRunMult;
const EXP_BEAST_RUN_MULT = 1.2;
const goblinChargobBeastExp = {
  ...goblinChargobBeast,
  id: 'goblinChargobBeastExp',
  displayName: 'Chargob Beast (Exp)',
  runSpeedMult: GOBLIN_RUN_SPEED * EXP_BEAST_RUN_MULT / goblinChargobBeast.baseMoveSpeed,
  strayRuns: true,
  description: goblinChargobBeast.description + ' Experimental: runs 1.2x as fast as a goblin.'
};
// Catcher hound: the goblin hound, but fast enough to out-run a stray beast
// clearly (run 1.9x the goblin's, 1.6x the beast's). The plain hound's run
// (1.3x the goblin's) only gains 10% on a beast and took ~13 s per stray.
const goblinCatcherHound = {
  ...goblinHound,
  id: 'goblinCatcherHound',
  displayName: 'Catcher Slickhound',
  runSpeedMult: 2.2,
  description: 'A very fast slickhound that runs down strayed chargob beasts.'
};
const goblinChargobExp = {
  ...goblinChargob,
  id: 'goblinChargobExp',
  displayName: 'Chargob (Exp)',
  chargob: { beastTypeId: 'goblinChargobBeastExp', handlersPerBeast: 3, catchers: { typeId: 'goblinCatcherHound', handlersPer: 3 } },
  description: 'Experimental chargob: the beasts run 1.2x as fast as a goblin, and one slickhound to every three handlers (rounded up) runs down the strays.'
};

// ---------------------------------------------------------------------------
// Elves, dwarves and orcs. Custom Battle / multiplayer only: every type below
// is closed to the campaign on both sides. The race record (RaceConfig.js)
// carries the shared numbers; bodyVariant equals the race id and selects the
// body look (render/mesh/RaceBodies.js). Weapons are the existing weapon
// types, so every combat table and AI rule applies unchanged.
// ---------------------------------------------------------------------------

function customRaceOf(base, race, id, displayName, massMult, overrides = {}) {
  return {
    ...base,
    id,
    displayName,
    race,
    bodyVariant: race,
    mass: (base.mass ?? 1.0) * massMult,
    spriteColor: RACE_SPRITE_COLOR[race],
    campaignPlayerAvailable: false,
    campaignAiAvailable: false,
    campaignAvailable: false,
    ...overrides
  };
}

const RACE_SPRITE_COLOR = { elf: '#7fbf8a', dwarf: '#b0703a', orc: '#5f7f3a', troll: '#8a9080' };

// --- Elves: light, fast, accurate -------------------------------------------
const ELF_MASS = 0.9;

const elfSwordsman = customRaceOf(swordsman, 'elf', 'elfSwordsman', 'Blade Dancer', ELF_MASS, {
  discipline: 'high',
  attackSpeedMultiplier: 1.35,
  helmetType: 'crestedHelm',
  // Leaps into the enemy ranks, over a spear wall (sim/LeapSystem.js).
  leapAttack: true,
  description: 'Graceful duellist with very fast attacks. Leaps over a spear wall into the ranks behind it. Steady and quick, but very fragile.'
});
const elfSwordsmanNoShield = withoutShield(elfSwordsman, 'elfSwordsmanNoShield', 'Blade Dancer (No Shield)', 'hood');

const elfSpearman = customRaceOf(spearman, 'elf', 'elfSpearman', 'Glade Spearman', ELF_MASS, {
  discipline: 'high',
  helmetType: 'conicalHelm',
  description: 'Disciplined long spearman, quicker than any human. Braces against cavalry; fragile if caught from the side.'
});
const elfSpearmanNoShield = withoutShield(elfSpearman, 'elfSpearmanNoShield', 'Glade Spearman (No Shield)', 'hood');

const elfArcher = customRaceOf(archer, 'elf', 'elfArcher', 'Ranger', ELF_MASS, {
  discipline: 'high',
  rangedRange: 26.0,
  // Faster draw than a human archer's default 35 ticks (CombatConfig.
  // rangedCooldownTicks) — the quickest hands of any archer in the game.
  rangedCooldownTicks: 26,
  // Never misses: each arrow follows its man (ProjectileSystem), so the
  // scatter number is only for show. A quarter of blockable arrows get
  // through the shield.
  rangedPerfectAim: true,
  rangedShieldPierce: 0.25,
  rangedAccuracy: 0.6,
  raceModifiers: { damageMult: 1.25 },
  description: 'Longbow marksman who never misses, and one arrow in four slips past a shield. Longest reach of any archer; helpless in melee.'
});

const elfHorsemen = customRaceOf(horsemen, 'elf', 'elfHorsemen', 'Silver Rider', ELF_MASS, {
  baseHp: 46,
  baseMoveSpeed: 2.9,
  discipline: 'high',
  helmetType: 'plumedHelm',
  description: 'Light cavalry on swift horses. Not as heavy as human horsemen but much faster. Hunts archers and routers; a braced spear wall will still kill him.'
});

// --- Dwarves: slow, armoured, stubborn --------------------------------------
const DWARF_MASS = 1.3;
// Dwarves lumber even more than their walk pace suggests: a weaker running
// burst than other infantry (walk speed is unaffected — see Gait.js, the
// walk gait is normalised to a fixed pace regardless of this multiplier).
const DWARF_RUN_MULT = RunConfig.infantryRunMult * 0.8;

const dwarfWarrior = customRaceOf(swordsman, 'dwarf', 'dwarfWarrior', 'Ironguard', DWARF_MASS, {
  discipline: 'high',
  attackSpeedMultiplier: 1.0,
  baseHp: 46,
  helmetType: 'nasalHelm',
  runSpeedMult: DWARF_RUN_MULT,
  // Shield root (RootSystem.js): the front-rank man can plant his shield
  // and brace — x3 mass, -30% damage taken, but cannot walk or turn and
  // swings at half speed. Only while his shield holds.
  canRoot: true,
  description: 'Mailed dwarf with sword and shield. Slow, but arrows and blades barely hurt him and he does not break. Fewer soldiers per unit. Can root the front rank in place to brace against a charge.'
});
const dwarfWarriorNoShield = withoutShield(dwarfWarrior, 'dwarfWarriorNoShield', 'Ironguard (No Shield)', 'nasalHelm');

const dwarfSpearman = customRaceOf(spearman, 'dwarf', 'dwarfSpearman', 'Stonewall Spearman', DWARF_MASS, {
  discipline: 'high',
  helmetType: 'conicalHelm',
  runSpeedMult: DWARF_RUN_MULT,
  canRoot: true,
  description: 'Immovable long spearman. A slow, armoured spear wall that braces against cavalry and shrugs off arrows. Can root the front rank in place to brace against a charge.'
});
const dwarfSpearmanNoShield = withoutShield(dwarfSpearman, 'dwarfSpearmanNoShield', 'Stonewall Spearman (No Shield)', 'roundCap');

const dwarfShortSpearman = customRaceOf(shortSpearman, 'dwarf', 'dwarfShortSpearman', 'Delver', DWARF_MASS, {
  discipline: 'high',
  helmetType: 'nasalHelm',
  runSpeedMult: DWARF_RUN_MULT,
  canRoot: true,
  description: 'Stocky short spearman. Cannot brace, but is hard to kill and deadly to cavalry. Can root the front rank in place to brace against a charge.'
});
const dwarfShortSpearmanNoShield = withoutShield(dwarfShortSpearman, 'dwarfShortSpearmanNoShield', 'Delver (No Shield)', 'roundCap');

const dwarfCrossbowman = customRaceOf(archer, 'dwarf', 'dwarfCrossbowman', 'Thunderer', DWARF_MASS, {
  discipline: 'high',
  rangedWeaponType: 'crossbow',
  rangedRange: 24.0,
  rangedAccuracy: 1.6,
  rangedCooldownTicks: 80,
  baseUnitSize: 10,
  helmetType: 'conicalHelm',
  runSpeedMult: DWARF_RUN_MULT,
  description: 'Heavy crossbow. Slow to reload, but every bolt hits hard and punches through armour. Slow and helpless in melee.'
});

// --- Orcs: big, brutal, short-tempered --------------------------------------
const ORC_MASS = 1.5;
// Orcs lumber: a much weaker running burst than other infantry.
const ORC_RUN_MULT = RunConfig.infantryRunMult * 0.7;

const orcWarrior = customRaceOf(swordsman, 'orc', 'orcWarrior', 'Orc Warrior', ORC_MASS, {
  discipline: 'low',
  runSpeedMult: ORC_RUN_MULT,
  attackSpeedMultiplier: 1.1,
  helmetType: 'nasalHelm',
  description: 'Hulking brawler with a crude blade. Hits much harder and takes more punishment than a human, but tires fast and loses heart sooner.'
});
const orcWarriorNoShield = withoutShield(orcWarrior, 'orcWarriorNoShield', 'Orc Warrior (No Shield)', 'bandedHelm');

const orcSpearman = customRaceOf(spearman, 'orc', 'orcSpearman', 'Orc Spearman', ORC_MASS, {
  discipline: 'low',
  runSpeedMult: ORC_RUN_MULT,
  helmetType: 'roundCap',
  description: 'Big orc with a long spear. Strong, but badly disciplined; his wall breaks easily when pressed.'
});
const orcSpearmanNoShield = withoutShield(orcSpearman, 'orcSpearmanNoShield', 'Orc Spearman (No Shield)', 'roundCap');

const orcArcher = customRaceOf(archer, 'orc', 'orcArcher', 'Orc Archer', ORC_MASS, {
  discipline: 'low',
  runSpeedMult: ORC_RUN_MULT,
  rangedRange: 17.0,
  rangedAccuracy: 2.8,
  baseUnitSize: 10,
  helmetType: 'roundCap',
  description: 'Short bows and poor aim, but the arrows come in thick and hit hard. Needs to close in before shooting.'
});

const orcBrute = customRaceOf(swordsman, 'orc', 'orcBrute', 'Orc Brute', ORC_MASS * 1.15, {
  discipline: 'low',
  runSpeedMult: ORC_RUN_MULT,
  baseHp: 56,
  attackSpeedMultiplier: 0.9,
  hasShield: false,
  shieldSide: null,
  helmetType: 'bandedHelm',
  // Look only: fights and swings as a swordsman.
  weaponModel: 'battleAxe',
  raceModifiers: { damageMult: 1.25, maxMoraleAdd: 0.1 },
  baseUnitSize: 10,
  description: 'Orc champion of the horde. No shield, a huge double-bladed axe and great strength; the steadiest and most dangerous of the orcs.'
});

// Orc on a chargob: one soldier is beast and rider together. Mass and HP are
// the two added up, the beast sets the pace and carries its spear weakness.
const orcBeastRider = customRaceOf(hobgoblinSwordsman, 'orc', 'orcBeastRider', 'Orc Chargob Rider', 1, {
  displayName: 'Orc Chargob Rider',
  discipline: 'low',
  mountType: 'chargob',
  mass: goblinChargobBeast.mass + swordsman.mass * ORC_MASS,   // 5.0
  // x orc hpMultiplier 1.65 = ~470: the beast's 400 plus an orc's 69.
  baseHp: 284,
  // x orc moveSpeedMultiplier 0.9 = the beast's walk.
  baseMoveSpeed: goblinChargobBeast.baseMoveSpeed / 0.9,
  runSpeedMult: goblinChargobBeast.runSpeedMult,
  // One blow for blade and tusks: fewer, heavier hits than an orc warrior.
  attackSpeedMultiplier: 1.0,
  raceModifiers: { damageMult: 1.7 },
  // The beast does the legwork.
  fatigueDrainMultiplier: 0.6,
  incomingDamageMultipliers: { spear: 1.5, shortSpear: 1.5 },
  collisionRadius: goblinChargobBeast.collisionRadius,
  formationSpacing: 1.8,
  preferredRows: 1,
  baseUnitSize: 5,
  helmetType: 'nasalHelm',
  // Pierce Spearwall — see goblinChargobBeast's comment on the flag.
  pierceSpearwall: true,
  // Physical bulk category — see goblinChargobBeast's comment on the flag.
  isLarge: true,
  // No officers (none in OfficerConfig): one death must not shatter so few.
  description: 'Orc astride a chargob. Few, huge and very hard to kill, hitting with blade and tusks at once. Slow, no charging cavalry, and weak to spears.'
});
delete orcBeastRider.excludesProperties;
delete orcBeastRider.championBodyVariant;

// --- Trolls ------------------------------------------------------------------
// Trolls eat their young and drive them into every hardship: the two young
// types are WORTHLESS (their rout or death shakes nobody else). All trolls
// regenerate (race). No troll unit has officers (none in OfficerConfig).
// bodyVariant differs per age: it picks the height of the model.
const trollAdult = customRaceOf(swordsman, 'troll', 'troll', 'Troll', 1, {
  weaponType: 'giantClub',
  // Giant, not large: a separate, heavier bulk category from the troll
  // juvenile/chargob/cavalry 'large' tag — see DefenderCategoryDamageModifiers.giant.
  isGiant: true,
  // The body weighs twice what the club strikes with.
  mass: 12,
  areaStrike: { mass: 6, radius: 1.4 },
  baseHp: 300,
  raceModifiers: { maxMoraleAdd: 0.25 },
  // Measured: the unit of 3 beats one human infantry unit, usually loses to two.
  powerScale: 2.8,
  baseMoveSpeed: 1.15,
  attackSpeedMultiplier: 0.2,
  runSpeedMult: ORC_RUN_MULT,
  discipline: 'normal',
  hasShield: false,
  shieldSide: null,
  helmetType: null,
  collisionRadius: 0.7,
  formationSpacing: 2.2,
  preferredRows: 1,
  baseUnitSize: 3,
  description: 'Giant twice the height of a man. Each sweep of the giant club strikes everyone around the target and sends them flying. Wounds close by themselves.'
});

const trollJuvenile = customRaceOf(swordsman, 'troll', 'trollJuvenile', 'Troll Juvenile', 1, {
  bodyVariant: 'trollJuvenile',
  isLarge: true,
  mass: 2.2,
  clubWeapon: true,
  noSwordSpecialistBonuses: true,
  baseHp: 100,
  discipline: 'low',
  hasShield: false,
  shieldSide: null,
  helmetType: null,
  collisionRadius: 0.35,
  formationSpacing: 1.0,
  baseUnitSize: 6,
  raceModifiers: { damageMult: 1.4, maxMoraleAdd: -0.2 },
  extraProperties: [Property.WORTHLESS],
  description: 'Young troll the size of an orc, swinging a club. Tough and regenerating. The adults do not care what happens to it.'
});

const trollYoungling = customRaceOf(shortSpearman, 'troll', 'trollYoungling', 'Troll Youngling', 1, {
  bodyVariant: 'trollYoungling',
  mass: 1.1,
  baseHp: 55,
  discipline: 'low',
  hasShield: false,
  shieldSide: null,
  helmetType: null,
  baseUnitSize: 12,
  raceModifiers: { maxMoraleAdd: -0.4 },
  extraProperties: [Property.WORTHLESS],
  description: 'Man-sized troll child with a short spear, driven ahead of the grown ones. Regenerates, breaks easily, and nobody mourns it.'
});

export const UnitTypes = {
  spearman,
  spearmanNoShield: withoutShield(spearman, 'spearmanNoShield', 'Long Spearman (No Shield)', 'roundCap'),
  shortSpearman,
  shortSpearmanNoShield,

  swordsman,
  swordsmanNoShield: withoutShield(swordsman, 'swordsmanNoShield', 'Swordsman (No Shield)', 'bandedHelm'),
  goblinSwordsman,
  goblinSwordsmanNoShield,
  eliteGoblinSwordsman,
  eliteGoblinSwordsmanNoShield,
  goblinSlave,
  goblinSlaveShortSpearman,

  goblinSpearman,
  goblinSpearmanNoShield,
  eliteGoblinSpearman,
  eliteGoblinSpearmanNoShield,

  goblinShortSpearman,
  goblinShortSpearmanNoShield,
  eliteGoblinShortSpearman,
  eliteGoblinShortSpearmanNoShield,

  hobgoblinWarrior,
  hobgoblinSpearman,
  hobgoblinShortSpearman,
  hobgoblinArcher,
  hobgoblinSwordsman,
  goblinWarlordRetinue,

  archer,
  goblinArcher,
  eliteGoblinArcher,
  goblinMegabowman,
  goblinHoundHandler,
  goblinHound,
  goblinChargob,
  goblinChargobBeast,
  goblinChargobExp,
  goblinChargobBeastExp,
  goblinCatcherHound,

  horsemen,
  horsemenNoShield: withoutShield(horsemen, 'horsemenNoShield', 'Horsemen (No Shield)', 'crestedHelm'),

  // Custom Battle / multiplayer races (see the block above).
  elfSwordsman,
  elfSwordsmanNoShield,
  elfSpearman,
  elfSpearmanNoShield,
  elfArcher,
  elfHorsemen,

  dwarfWarrior,
  dwarfWarriorNoShield,
  dwarfSpearman,
  dwarfSpearmanNoShield,
  dwarfShortSpearman,
  dwarfShortSpearmanNoShield,
  dwarfCrossbowman,

  orcWarrior,
  orcWarriorNoShield,
  orcSpearman,
  orcSpearmanNoShield,
  orcArcher,
  orcBrute,
  orcBeastRider,

  troll: trollAdult,
  trollJuvenile,
  trollYoungling
};