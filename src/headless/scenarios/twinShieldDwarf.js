// Twin-shield dwarves (two shields, shield bash) against human swordsmen, a
// spear wall and archers, in three separate fights. Smoke test for the type:
// the spear fight should show his bash crawling at a tenth of speed.
import { unit, FACE_SOUTH, FACE_NORTH } from './helpers.js';

const FIGHTS = [
  { id: 'sword', x: -40, enemy: 'swordsman' },
  { id: 'spear', x: 0, enemy: 'spearman' },
  { id: 'archer', x: 40, enemy: 'archer' }
];

export default {
  id: 'twin-shield-dwarf',
  name: 'Twin-shield dwarves vs swords, spears and archers',
  description: 'Two-shield dwarf bash fighters against human swordsmen, a long-spear wall and archers, three separate fights.',
  maxTicks: 2400,
  aiTeams: ['blue', 'red'],
  build() {
    const units = [];
    for (const f of FIGHTS) {
      const ranged = f.enemy === 'archer';
      units.push(unit(`blue-${f.id}`, 'blue', 'dwarfTwinShield', f.x, -12, FACE_SOUTH, { rows: 3, cols: 6 }));
      units.push(unit(`red-${f.id}`, 'red', f.enemy, f.x, ranged ? 18 : 12, FACE_NORTH, { rows: ranged ? 2 : 3, cols: 6 }));
    }
    return units;
  }
};
