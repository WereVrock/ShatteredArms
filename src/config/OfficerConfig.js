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

// Officer names come from a culture pool. Human pools (professionals, free
// folk) are invented words, not names of any real-world culture.
const POOLS = {
  professionals: ['Valdren', 'Quillan', 'Marrowe', 'Tessik', 'Brannoc', 'Ordane', 'Sevrin', 'Halvane', 'Ruxley', 'Corvane', 'Dessa', 'Ismeer', 'Kelvane', 'Marn', 'Yorvik', 'Pellan', 'Thessa', 'Wrenlow', 'Adrix', 'Belmar', 'Calloway', 'Dovane', 'Essarin', 'Fendral', 'Garrowe', 'Hestin', 'Jorvane', 'Lissome', 'Morvane', 'Nessik'],
  freeFolk: ['Brokh', 'Tamsk', 'Yelvar', 'Dunnoc', 'Orrel', 'Fenwick', 'Grettle', 'Hobart', 'Kessa', 'Loomis', 'Marrik', 'Nubb', 'Pettrel', 'Quenna', 'Rooke', 'Sedge', 'Tarn', 'Ulvane', 'Wickle', 'Yarrow', 'Bracken', 'Dorrel', 'Elmsy', 'Hask'],
  trollSlaves: ['Yoke', 'Shackle', 'Grist', 'Dreg', 'Scrape', 'Hobble', 'Flinch', 'Cringe', 'Welt', 'Smudge'],
  goblinSlaves: ['Chain', 'Mudge', 'Nettle', 'Lash', 'Cower', 'Sniv', 'Drudge', 'Scuff', 'Tally', 'Mope'],
  goblins: ['Snik', 'Rattle', 'Wort', 'Grub', 'Vorka', 'Skiv', 'Nib', 'Gorm', 'Sprat', 'Skarn', 'Ulga', 'Drizz', 'Fizz', 'Brak', 'Yip', 'Zagra', 'Krell', 'Vix', 'Twig', 'Pox', 'Needle', 'Sirka', 'Nurk', 'Hesk', 'Boomer', 'Gidge', 'Clank', 'Yazga', 'Leash', 'Muzzle', 'Goad', 'Hobb', 'Prod'],
  hobgoblins: ['Drogan', 'Mazga', 'Urok', 'Bolg', 'Ashka', 'Durn', 'Torvak', 'Grisha', 'Muk', 'Rukh', 'Vasha', 'Olg', 'Zhar', 'Ilga', 'Brun'],
  elves: ['Aelindra', 'Faelar', 'Sylwen', 'Thalion', 'Mirael', 'Erevan', 'Legolan', 'Naivara', 'Ilmar', 'Caelith', 'Vaeril', 'Anorel'],
  dwarves: ['Thorgrim', 'Brunhild', 'Dolgan', 'Borin', 'Ragna', 'Thrain', 'Balin', 'Hilda', 'Gimrik', 'Durgan', 'Helga', 'Orsik', 'Kharzak', 'Brynja', 'Rolf'],
  orcs: ['Grashnak', 'Ushra', 'Mogdul', 'Dorgul', 'Zulga', 'Krag', 'Skrit', 'Narza', 'Burz', 'Gorbash', 'Ogra', 'Thrak']
};

function cultureOf(id) {
  if (id.startsWith('freeFolk')) return 'freeFolk';
  if (id === 'goblinSlaveShortSpearman') return 'trollSlaves';
  if (id === 'goblinSlave') return 'goblinSlaves';
  if (id.startsWith('hobgoblin')) return 'hobgoblins';
  if (/^(elite)?[gG]oblin/.test(id)) return 'goblins';
  if (id.startsWith('elf')) return 'elves';
  if (id.startsWith('dwarf')) return 'dwarves';
  if (id.startsWith('orc')) return 'orcs';
  return 'professionals';
}

// Types that field officers (companions, beasts, commanders and the Warlord's
// retinue have none). Names come from the type's culture pool.
const HAS_OFFICERS = new Set([
  'spearman', 'shortSpearman', 'swordsman', 'archer', 'horsemen',
  'freeFolkSpearman', 'freeFolkCrossbowman', 'freeFolkHorsemen', 'freeFolkHorseHerder',
  'goblinSwordsman', 'eliteGoblinSwordsman', 'goblinSlave', 'goblinSlaveShortSpearman',
  'goblinSpearman', 'eliteGoblinSpearman', 'goblinShortSpearman', 'eliteGoblinShortSpearman',
  'hobgoblinSwordsman', 'hobgoblinWarrior', 'hobgoblinSpearman', 'hobgoblinShortSpearman', 'hobgoblinArcher',
  'goblinArcher', 'eliteGoblinArcher', 'goblinMegabowman', 'goblinHoundHandler',
  'elfSwordsman', 'elfSpearman', 'elfArcher', 'elfHorsemen',
  'dwarfWarrior', 'dwarfTwinShield', 'dwarfSpearman', 'dwarfShortSpearman', 'dwarfCrossbowman',
  'orcWarrior', 'orcSpearman', 'orcArcher', 'orcBrute', 'goblinChargob'
]);

// Stable pick: the same unit type always gets the same trio, but two types of
// one culture usually differ. [captain, first lieutenant, second lieutenant]
function namesFor(id) {
  const pool = POOLS[cultureOf(id)];
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619) >>> 0;
  const out = [0, 1, 2].map(i => pool[(h + i) % pool.length]);
  return out;
}

// Officer definitions { rank, name } of a unit type at an upgrade level, or
// an empty list for types without any (companions such as hounds and beasts,
// and the Warlord's retinue, which the champion leads himself).
export function officersFor(typeDef, level = 0) {
  const id = typeDef && typeDef.id;
  if (!id) return [];
  const base = id.replace(/NoShield$/, '');
  if (!HAS_OFFICERS.has(base)) return [];
  const names = namesFor(base);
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
