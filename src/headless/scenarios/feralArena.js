// Feral AI (blue) vs best_possible (red), mixed armies. Checks that Feral
// units walk at the nearest enemy, run inside archer range and that ranged
// units shoot; see src/ai/FeralAI.js. Run from headless.html.
import { unit, FACE_SOUTH, FACE_NORTH } from './helpers.js';

const RECIPE = [['spearman', -8, 0], ['spearman', 8, 0], ['archer', 0, 8], ['horsemen', -16, 4]];

function army(t, frontZ, face) {
  const back = t === 'blue' ? -1 : 1;
  return RECIPE.map(([type, x, depth], i) =>
    unit(`${t}-${type}-${i + 1}`, t, type, x, frontZ + back * depth, face));
}

export const feralArena = {
  id: 'feral-arena',
  name: 'Feral AI vs best',
  description: 'Blue Feral (walk at nearest, run inside archer range) vs red best_possible.',
  maxTicks: 4500,
  aiTeams: ['blue', 'red'],
  aiTierByTeamId: { blue: 'feral', red: 'best_possible' },
  build() {
    return [...army('blue', -30, FACE_SOUTH), ...army('red', 30, FACE_NORTH)];
  }
};

export default feralArena;
