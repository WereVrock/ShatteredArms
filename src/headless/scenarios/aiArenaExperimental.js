// AI arena: experimental tier (blue) vs best_possible (red). No chargobs.
// Several army shapes so a tier change is judged on more than one matchup.
// `aiTierByTeamId` is only the default; src/headless/AiArena.js overrides it
// to mirror the sides. Run by hand from headless.html or through runArena().
import { unit, FACE_SOUTH, FACE_NORTH } from './helpers.js';

// recipe: [typeKey, x, zFromFront]; z is measured behind the front line.
function army(t, frontZ, face, recipe) {
  const back = t === 'blue' ? -1 : 1;
  return recipe.map(([type, x, depth], i) =>
    unit(`${t}-${type}-${i + 1}`, t, type, x, frontZ + back * depth, face));
}

function arena(id, name, description, recipe, maxTicks = 4500) {
  return {
    id,
    name,
    description,
    maxTicks,
    aiTeams: ['blue', 'red'],
    aiTierByTeamId: { blue: 'experimental', red: 'best_possible' },
    // `this.buildOrder` is set by AiArena: 'redFirst' lists red units first.
    // The sim handles soldiers in array order, so listing order is a side edge.
    build() {
      const blue = army('blue', -18, FACE_SOUTH, recipe);
      const red = army('red', 18, FACE_NORTH, recipe);
      return this.buildOrder === 'redFirst' ? [...red, ...blue] : [...blue, ...red];
    }
  };
}

export const arenaMixed = arena(
  'ai-arena-mixed', 'AI arena: mixed army',
  'Three spears, archers and two cavalry per side. Experimental (blue) vs best (red).',
  [['spearman', -8, 0], ['spearman', 0, 0], ['spearman', 8, 0],
   ['archer', 0, 8], ['horsemen', -16, 4], ['horsemen', 16, 4]]);

export const arenaCavalry = arena(
  'ai-arena-cavalry', 'AI arena: cavalry heavy',
  'Two spears, four cavalry and an archer per side. Flank answers and charge timing.',
  [['spearman', -5, 0], ['spearman', 5, 0], ['archer', 0, 8],
   ['horsemen', -18, 3], ['horsemen', -10, 6], ['horsemen', 10, 6], ['horsemen', 18, 3]]);

export const arenaArchers = arena(
  'ai-arena-archers', 'AI arena: archer heavy',
  'Two spears, three archer units and one cavalry per side. Focus fire and screening.',
  [['spearman', -6, 0], ['spearman', 6, 0],
   ['archer', -8, 7], ['archer', 0, 8], ['archer', 8, 7], ['horsemen', 16, 4]]);

export const arenaInfantry = arena(
  'ai-arena-infantry', 'AI arena: infantry only',
  'Five spear units per side, no cavalry or archers. Line cohesion and weak-point focus.',
  [['spearman', -16, 0], ['spearman', -8, 0], ['spearman', 0, 0], ['spearman', 8, 0], ['spearman', 16, 0]]);

// Short names for tools/arena_run.py.
export const ARENAS = {
  mixed: arenaMixed, cavalry: arenaCavalry, archers: arenaArchers, infantry: arenaInfantry
};

export default arenaMixed;
