// ===== CustomRaceUnitTypes.js =====
// Elves, dwarves, orcs and trolls. Custom Battle / multiplayer only: every
// type below is closed to the campaign on both sides. The race record
// (RaceConfig.js) carries the shared numbers; bodyVariant equals the race id
// and selects the body look (render/mesh/RaceBodies.js and OrcBodyBuilder.js).
// The Orc Brute is the exception: race 'orc', but its own 'orcBrute' body
// build. Weapons are the existing weapon types, so every combat table and AI
// rule applies unchanged.
//
// Split out of UnitTypes.js, which still owns the human/goblin base types
// these are derived from. Built by buildCustomRaceUnitTypes(), called from
// UnitTypes.js with its own base types passed in, rather than imported here —
// UnitTypes.js imports THIS file, so importing back would be a circular
// module dependency and the base consts (swordsman, etc.) would not be
// initialized yet when this file's top-level code ran.

import { Property } from './Properties.js';
import { RunConfig } from './RunConfig.js';

export function buildCustomRaceUnitTypes({
  swordsman, spearman, archer, horsemen, shortSpearman, hobgoblinSwordsman, goblinChargobBeast,
  withoutShield
}) {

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
  hasShield: false, shieldSide: null, dualSwords: true,
  helmetType: 'crestedHelm',
  // Leaps into the enemy ranks, over a spear wall (sim/LeapSystem.js).
  leapAttack: true,
  description: 'Graceful duellist with very fast attacks. Leaps over a spear wall, briefly preventing new attacks. Landing blasts lighter enemies with his own mass. Steady and quick, but very fragile.'
});
// Kept for saved rosters; both variants now use the same paired blades.
const elfSwordsmanNoShield = withoutShield(elfSwordsman, 'elfSwordsmanNoShield', 'Blade Dancer', 'hood');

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

// Twin-shield dwarf: two shields, no weapon. Front shield ahead, side shield to
// his right (sim/TwinGuard.js); both turn to the enemy in melee when no shooter
// is on his right, and then a blow lands half as often as against one shield.
// His special (canRoot, RootSystem): both shields slammed into the ground. He
// then never attacks, weighs 1.5x a normal root and takes half a normal root's
// damage (CombatConfig.root.twin). He attacks with a shield bash: a club's
// numbers (WeaponMatchup.shieldBash) at a slow pace, and a tenth of his speed
// into a spear wall (spearWallAttackSpeedMult). weaponType stays 'sword' for
// the matchup rules; the club-style numbers and bonuses come from the keys.
const dwarfTwinShield = customRaceOf(swordsman, 'dwarf', 'dwarfTwinShield', 'Twinshield', DWARF_MASS * 1.1, {
  discipline: 'high',
  baseHp: 46,
  helmetType: 'nasalHelm',
  runSpeedMult: DWARF_RUN_MULT,
  canRoot: true,
  twinShield: true,
  shieldSide: 'front',
  shieldAttack: true,
  weaponMatchupKey: 'shieldBash',
  noSwordSpecialistBonuses: true,
  attackSpeedMultiplier: 0.55,
  spearWallAttackSpeedMult: 0.1,
  description: 'Dwarf with a shield in each hand, one facing front and one to the right. In melee, with no shooter on his right, both face the enemy and a blow lands half as often. Fights with slow shield bashes, almost useless against a spear wall. Can slam both shields into the ground: he cannot attack or move, weighs 1.5x a rooted dwarf and takes half the damage.'
});

const dwarfSpearman = customRaceOf(spearman, 'dwarf', 'dwarfSpearman', 'Stonewall Spearman', DWARF_MASS, {
  discipline: 'high',
  helmetType: 'conicalHelm',
  runSpeedMult: DWARF_RUN_MULT,
  canRoot: true,
  // Same side/front shield stance as other long spearmen, but the normal dwarf
  // shield and full cover (no buckler, no block penalty).
  fullShield: true,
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
// Orcs take up more room than a human: their bodies are ~35% wider, so they
// push apart and bunch up at a bigger separation (0.5 is the human default).
const ORC_COLLISION = 0.55;
// Orcs lumber: a much weaker running burst than other infantry.
const ORC_RUN_MULT = RunConfig.infantryRunMult * 0.7;

const orcWarrior = customRaceOf(swordsman, 'orc', 'orcWarrior', 'Orc Warrior', ORC_MASS, {
  discipline: 'low',
  collisionRadius: ORC_COLLISION,
  runSpeedMult: ORC_RUN_MULT,
  attackSpeedMultiplier: 1.1,
  helmetType: 'nasalHelm',
  description: 'Hulking brawler with a crude blade. Hits much harder and takes more punishment than a human, but tires fast and loses heart sooner.'
});
const orcWarriorNoShield = withoutShield(orcWarrior, 'orcWarriorNoShield', 'Orc Warrior (No Shield)', 'bandedHelm');

const orcSpearman = customRaceOf(spearman, 'orc', 'orcSpearman', 'Orc Spearman', ORC_MASS, {
  discipline: 'low',
  collisionRadius: ORC_COLLISION,
  runSpeedMult: ORC_RUN_MULT,
  helmetType: 'roundCap',
  description: 'Big orc with a long spear. Strong, but badly disciplined; his wall breaks easily when pressed.'
});
const orcSpearmanNoShield = withoutShield(orcSpearman, 'orcSpearmanNoShield', 'Orc Spearman (No Shield)', 'roundCap');

const orcArcher = customRaceOf(archer, 'orc', 'orcArcher', 'Orc Archer', ORC_MASS, {
  discipline: 'low',
  collisionRadius: ORC_COLLISION,
  runSpeedMult: ORC_RUN_MULT,
  rangedRange: 17.0,
  rangedAccuracy: 2.8,
  baseUnitSize: 10,
  helmetType: 'roundCap',
  description: 'Short bows and poor aim, but the arrows come in thick and hit hard. Needs to close in before shooting.'
});

const orcBrute = customRaceOf(swordsman, 'orc', 'orcBrute', 'Orc Brute', ORC_MASS * 1.15, {
  extraProperties: [Property.CLEAVE],
  // Its own body build (OrcBodyBuilder.js): hunched, far wider, head thrust
  // forward with an undershot jaw and oversized tusks.
  bodyVariant: 'orcBrute',
  discipline: 'low',
  // Bigger than a rank orc; still clears his 1.2 formation spacing when two
  // brutes stand shoulder to shoulder.
  collisionRadius: 0.6,
  // The new brute body is ~1.3 wide at the shoulders, wider than the human
  // 1.2 slot: give the big bodies a wider slot so they do not interpenetrate
  // in formation.
  formationSpacing: 1.35,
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
  mounted: true,
  cavalryTactics: true,
  countsAsCavalry: true,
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
  description: 'Orc astride a chargob. Few, huge and very hard to kill, hitting with blade and tusks at once. Charges hard, but is slow and weak to spears.'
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
  // The grown troll is too heavy to run (youngling and juvenile still do).
  canRun: false,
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

return {
  elfSwordsman, elfSwordsmanNoShield, elfSpearman, elfSpearmanNoShield, elfArcher, elfHorsemen,
  dwarfWarrior, dwarfWarriorNoShield, dwarfTwinShield, dwarfSpearman, dwarfSpearmanNoShield,
  dwarfShortSpearman, dwarfShortSpearmanNoShield, dwarfCrossbowman,
  orcWarrior, orcWarriorNoShield, orcSpearman, orcSpearmanNoShield, orcArcher, orcBrute, orcBeastRider,
  trollAdult, trollJuvenile, trollYoungling
};
}
