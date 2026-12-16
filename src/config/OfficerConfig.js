// ===== OfficerConfig.js =====
// Unit officers: captains and lieutenants. Skeleton units have none.
// Shielded and unshielded variants share their names. Data only.
//
// Officers are EXTRA soldiers on top of the unit's size. The roster never
// counts them: every battle starts with the full set for the unit's upgrade
// level. Rules: sim/Officers.js, sim/MoraleSystem.js (death shock and
// shatter), campaign/OfficerOutcome.js (after the battle).

export const OfficerStats = {
  captain: {
    label: 'Captain',
    hpMult: 1.5,
    damageMult: 1.2,
    moraleBonus: 20,
    // One-off morale loss of every soldier in the unit when this officer dies.
    deathShock: 45
  },
  lieutenant: {
    label: 'Lieutenant',
    hpMult: 1.3,
    damageMult: 1.1,
    moraleBonus: 10,
    deathShock: 30
  }
};

// Officers by upgrade level: not upgraded, x2, x3.
export const OFFICER_RANKS = [
  ['lieutenant'],
  ['captain', 'lieutenant'],
  ['captain', 'lieutenant', 'lieutenant']
];

// [captain, first lieutenant, second lieutenant]
const NAMES = {
  spearman: ['Aldric', 'Berna', 'Osric'],
  shortSpearman: ['Corvin', 'Dilan', 'Maren'],
  swordsman: ['Edric', 'Ferah', 'Willem'],
  archer: ['Garran', 'Hazel', 'Selin'],
  horsemen: ['Isolde', 'Kerem', 'Roderic'],
  goblinSwordsman: ['Snik', 'Rattle', 'Wort'],
  eliteGoblinSwordsman: ['Grub', 'Vorka', 'Skiv'],
  goblinSlave: ['Chain', 'Mudge', 'Nettle'],
  goblinSlaveShortSpearman: ['Chain', 'Mudge', 'Nettle'],
  goblinSpearman: ['Nib', 'Gorm', 'Sprat'],
  eliteGoblinSpearman: ['Skarn', 'Ulga', 'Drizz'],
  goblinShortSpearman: ['Fizz', 'Brak', 'Yip'],
  eliteGoblinShortSpearman: ['Zagra', 'Krell', 'Vix'],
  hobgoblinSwordsman: ['Drogan', 'Mazga', 'Urok'],
  hobgoblinWarrior: ['Bolg', 'Ashka', 'Durn'],
  hobgoblinSpearman: ['Torvak', 'Grisha', 'Muk'],
  hobgoblinShortSpearman: ['Rukh', 'Vasha', 'Olg'],
  hobgoblinArcher: ['Zhar', 'Ilga', 'Brun'],
  goblinArcher: ['Twig', 'Pox', 'Needle'],
  eliteGoblinArcher: ['Sirka', 'Nurk', 'Hesk'],
  goblinMegabowman: ['Boomer', 'Gidge', 'Clank'],
  goblinHoundHandler: ['Yazga', 'Leash', 'Muzzle'],
  elfSwordsman: ['Aelindra', 'Faelar', 'Sylwen'],
  elfSpearman: ['Thalion', 'Mirael', 'Erevan'],
  elfArcher: ['Legolan', 'Naivara', 'Ilmar'],
  elfHorsemen: ['Caelith', 'Vaeril', 'Anorel'],
  dwarfWarrior: ['Thorgrim', 'Brunhild', 'Dolgan'],
  dwarfTwinShield: ['Borin', 'Ragna', 'Thrain'],
  dwarfSpearman: ['Balin', 'Hilda', 'Gimrik'],
  dwarfShortSpearman: ['Durgan', 'Helga', 'Orsik'],
  dwarfCrossbowman: ['Kharzak', 'Brynja', 'Rolf'],
  orcWarrior: ['Grashnak', 'Ushra', 'Mogdul'],
  orcSpearman: ['Dorgul', 'Zulga', 'Krag'],
  orcArcher: ['Skrit', 'Narza', 'Burz'],
  orcBrute: ['Gorbash', 'Ogra', 'Thrak'],
  goblinChargob: ['Goad', 'Hobb', 'Prod'],
};

// Officer definitions { rank, name } of a unit type at an upgrade level, or
// an empty list for types without any (companions such as hounds and beasts,
// and the Warlord's retinue, which the champion leads himself).
export function officersFor(typeDef, level = 0) {
  const id = typeDef && typeDef.id;
  if (!id) return [];
  const names = NAMES[id] || NAMES[id.replace(/NoShield$/, '')];
  if (!names) return [];
  // Slaves (typeDef.singleLieutenant) never get a captain or a second
  // lieutenant: exactly one lieutenant at any upgrade level.
  const ranks = typeDef.singleLieutenant
    ? OFFICER_RANKS[0]
    : OFFICER_RANKS[Math.max(0, Math.min(OFFICER_RANKS.length - 1, level))];
  let lieutenants = 0;
  return ranks.map(rank => ({
    rank,
    name: rank === 'captain' ? names[0] : names[1 + lieutenants++]
  }));
}
