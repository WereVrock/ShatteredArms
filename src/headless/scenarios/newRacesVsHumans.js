// Elf, dwarf and orc armies (Custom Battle races) against an equal-sized human
// army each, three fights side by side. Smoke test for the new unit types.
import { unit, FACE_SOUTH, FACE_NORTH } from './helpers.js';

const ARMIES = [
  { id: 'elf', x: -40, types: ['elfSwordsman', 'elfSpearman', 'elfArcher'] },
  { id: 'dwarf', x: 0, types: ['dwarfWarrior', 'dwarfSpearman', 'dwarfCrossbowman'] },
  { id: 'orc', x: 40, types: ['orcWarrior', 'orcSpearman', 'orcArcher'] }
];

export default {
  id: 'new-races-vs-humans',
  name: 'Elves, dwarves and orcs vs humans',
  description: 'Each new race (sword, long spear, ranged) against human sword, long spear and archers, in three separate fights.',
  maxTicks: 2400,
  aiTeams: ['blue', 'red'],
  build() {
    const units = [];
    for (const a of ARMIES) {
      const humans = ['swordsman', 'spearman', 'archer'];
      a.types.forEach((typeKey, i) => {
        const x = a.x + (i - 1) * 8;
        const ranged = i === 2;
        units.push(unit(`blue-${a.id}-${i}`, 'blue', typeKey, x, ranged ? -18 : -12, FACE_SOUTH, { rows: ranged ? 2 : 3, cols: 6 }));
        units.push(unit(`red-${a.id}-${i}`, 'red', humans[i], x, ranged ? 18 : 12, FACE_NORTH, { rows: ranged ? 2 : 3, cols: 6 }));
      });
    }
    return units;
  }
};
