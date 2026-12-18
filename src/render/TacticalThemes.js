// ===== TacticalThemes.js =====
// Which tent the tactical map lies in. One theme per race; the race is the one
// most of the player's team is made of, read once when the battle starts.
// Mercenary (human) tents follow the biome as before; other races keep their own.
//
// A theme: look colours (sRGB 0-255), the table and wall painters
// (TacticalSurfaces.js), the candle light and which props to set out
// (TacticalProps*.js). Render only.
import { raceOf } from '../config/RaceConfig.js';

const HUMAN_BIOME_LOOK = {
  arid: { wood: [142, 102, 62], wall: [200, 174, 124], paper: [214, 194, 150] },
  oasis: { wood: [138, 98, 60], wall: [196, 172, 128], paper: [212, 192, 150] },
  volcanic: { wood: [52, 36, 30], wall: [96, 64, 54], paper: [168, 146, 118] },
  wasteland: { wood: [70, 54, 42], wall: [112, 98, 82], paper: [182, 166, 134] },
  highland: { wood: [82, 62, 48], wall: [122, 128, 138], paper: [200, 194, 176] },
  marsh: { wood: [70, 62, 42], wall: [104, 112, 88], paper: [184, 172, 130] },
  jungle: { wood: [72, 56, 34], wall: [108, 126, 84], paper: [186, 176, 130] },
  seaside: { wood: [112, 96, 80], wall: [168, 164, 146], paper: [204, 192, 156] },
  steppes: { wood: [100, 70, 44], wall: [152, 116, 82], paper: [198, 176, 134] },
  ruins: { wood: [80, 66, 52], wall: [120, 116, 106], paper: [190, 176, 144] },
};

const CANDLE = { core: [255, 176, 86], mid: [220, 120, 46], flame: [255, 250, 210], radius: 1.25, alpha: 0.34, flicker: 1 };

export const THEMES = {
  // Mercenaries: the wooden war table in a canvas tent.
  mercenary: {
    id: 'mercenary',
    look: { wood: [96, 62, 38], wall: [150, 130, 96], paper: [196, 178, 136] },
    table: { style: 'wood' }, wall: 'canvas', light: CANDLE, props: 'mercenary',
  },
  // Skeletons: cold black wood, funeral shroud, a green flame on a skull.
  skeleton: {
    id: 'skeleton',
    look: { wood: [44, 46, 52], wall: [54, 58, 64], paper: [176, 170, 150] },
    table: { style: 'wood', webs: true, tone: [0.7, 1.0] }, wall: 'shroud',
    light: { core: [90, 255, 170], mid: [30, 150, 110], flame: [220, 255, 235], radius: 1.1, alpha: 0.3, flicker: 0.7 },
    props: 'skeleton',
  },
  // Goblins: scrap planks, patched hides, a candle stub on a skull, bones.
  goblin: {
    id: 'goblin',
    look: { wood: [78, 66, 40], wall: [92, 84, 52], paper: [170, 156, 108] },
    table: { style: 'wood', rough: true, stains: true, mismatch: true }, wall: 'hide',
    light: { core: [255, 200, 90], mid: [200, 130, 30], flame: [255, 245, 190], radius: 1.15, alpha: 0.32, flicker: 1.3 },
    props: 'goblin',
  },
  // Orcs: gouged planks under war hides, a roaring brazier, trophies.
  orc: {
    id: 'orc',
    look: { wood: [64, 44, 32], wall: [88, 58, 44], paper: [172, 146, 112] },
    table: { style: 'wood', rough: true, scars: true, stains: true, blood: true }, wall: 'hide',
    light: { core: [255, 110, 40], mid: [200, 50, 15], flame: [255, 220, 150], radius: 1.4, alpha: 0.4, flicker: 1.5 },
    props: 'orc',
  },
  // Dwarves: a granite table with gold rune inlay, stone hall, a brass lamp.
  dwarf: {
    id: 'dwarf',
    look: { wood: [92, 90, 96], wall: [78, 74, 76], paper: [204, 190, 150] },
    table: { style: 'stone' }, wall: 'brick',
    light: { core: [255, 150, 50], mid: [220, 90, 20], flame: [255, 235, 170], radius: 1.3, alpha: 0.36, flicker: 0.6 },
    props: 'dwarf',
  },
  // Elves: pale carved wood with vines, white silk, a crystal lantern.
  elf: {
    id: 'elf',
    look: { wood: [168, 134, 92], wall: [224, 222, 206], paper: [226, 216, 184] },
    table: { style: 'wood', vine: true, tone: [0.92, 1.08], fine: true }, wall: 'silk',
    light: { core: [170, 235, 255], mid: [90, 170, 210], flame: [240, 255, 255], radius: 1.2, alpha: 0.26, flicker: 0.3 },
    props: 'elf',
  },
  // Trolls: bare cave floor under a rock roof, a fire pit and heaps of skulls.
  troll: {
    id: 'troll',
    look: { wood: [58, 52, 48], wall: [40, 36, 34], paper: [160, 144, 112] },
    table: { style: 'cave' }, wall: 'rock',
    light: { core: [255, 130, 40], mid: [190, 70, 15], flame: [255, 220, 140], radius: 1.35, alpha: 0.38, flicker: 1.6 },
    props: 'troll',
  },
};

// Race record id -> theme id. Champions and humans are the mercenary tent.
const THEME_OF_RACE = {
  human: 'mercenary', champion: 'mercenary',
  skeleton: 'skeleton', animated: 'skeleton',
  goblin: 'goblin', hobgoblin: 'goblin', chargob: 'goblin', goblin_warlord_champion: 'goblin',
  orc: 'orc', dwarf: 'dwarf', elf: 'elf', troll: 'troll',
};

// Race that most of the team's living soldiers belong to. Null without units.
export function majorityThemeId(unitsById, teamId) {
  if (!unitsById) return null;
  const count = new Map();
  for (const unit of unitsById.values()) {
    if (unit.teamId !== teamId) continue;
    const lead = unit.soldiers && unit.soldiers[0];
    if (!lead || !lead.unitTypeDef) continue;
    const def = lead.unitTypeDef;
    // The Goblin Warlord and his retinue are goblins whatever race record they read.
    const id = def.championBodyVariant === 'goblinWarlord' ? 'goblin' : (THEME_OF_RACE[raceOf(def).id] || 'mercenary');
    const n = unit.getAliveSoldiers().length;
    if (n > 0) count.set(id, (count.get(id) || 0) + n);
  }
  let best = null, bestN = 0;
  for (const [id, n] of count) if (n > bestN) { best = id; bestN = n; }
  return best;
}

// Theme for a race, with the biome look for mercenaries.
export function themeFor(themeId, biomeId) {
  const base = THEMES[themeId] || THEMES.mercenary;
  if (base.id === 'mercenary' && HUMAN_BIOME_LOOK[biomeId]) return { ...base, look: HUMAN_BIOME_LOOK[biomeId], biome: biomeId };
  return base;
}
