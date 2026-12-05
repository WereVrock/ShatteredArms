// Elite goblin sword, spear and archers against the human equivalents.
import { unit, FACE_SOUTH, FACE_NORTH } from './helpers.js';

export default {
  id: 'elite-goblins-vs-humans',
  name: 'Elite goblins vs humans',
  description: 'Elite goblin sword, long spear and archers against human sword, spear and archers.',
  maxTicks: 1800,
  aiTeams: ['blue', 'red'],
  build() {
    const goblin = { rows: 4, cols: 8 };
    return [
      unit('blue-esword', 'blue', 'eliteGoblinSwordsman', -4, -12, FACE_SOUTH, goblin),
      unit('blue-espear', 'blue', 'eliteGoblinSpearman', 4, -12, FACE_SOUTH, goblin),
      unit('blue-earcher', 'blue', 'eliteGoblinArcher', 0, -18, FACE_SOUTH, { rows: 3, cols: 8 }),

      unit('red-sword', 'red', 'swordsman', 4, 12, FACE_NORTH),
      unit('red-spear', 'red', 'spearman', -4, 12, FACE_NORTH),
      unit('red-archer', 'red', 'archer', 0, 18, FACE_NORTH, { rows: 2, cols: 6 })
    ];
  }
};
