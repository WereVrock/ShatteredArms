// A troll clan (one unit of each age) against a human army of about the same
// size on the field. Exercises the giant club (area strike, fling) and
// Regeneration.
import { unit, FACE_SOUTH, FACE_NORTH } from './helpers.js';

export default {
  id: 'trolls-vs-humans',
  name: 'Trolls vs humans',
  description: 'Troll, juvenile and youngling units against human swords, spears, horsemen and archers.',
  maxTicks: 2400,
  aiTeams: ['blue', 'red'],
  build() {
    return [
      unit('blue-troll', 'blue', 'troll', 0, -12, FACE_SOUTH, { rows: 1, cols: 3 }),
      unit('blue-juvenile', 'blue', 'trollJuvenile', -9, -12, FACE_SOUTH, { rows: 1, cols: 6 }),
      unit('blue-youngling', 'blue', 'trollYoungling', 9, -12, FACE_SOUTH, { rows: 2, cols: 6 }),
      unit('red-swords', 'red', 'swordsman', -9, 12, FACE_NORTH, { rows: 3, cols: 6 }),
      unit('red-spears', 'red', 'spearman', 0, 12, FACE_NORTH, { rows: 3, cols: 6 }),
      unit('red-horse', 'red', 'horsemen', 12, 14, FACE_NORTH, { rows: 2, cols: 5 }),
      unit('red-archers', 'red', 'archer', 0, 18, FACE_NORTH, { rows: 2, cols: 6 })
    ];
  }
};
