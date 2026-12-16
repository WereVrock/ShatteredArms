// ===== src/render/mesh/HobgoblinLook.js =====
// Per-soldier look for hobgoblins. Hobgoblins are disciplined, uniformly armed
// soldiers, so the spread is small: skin and steel shades, the depth of the
// team cloth, a small helmet fitting, nose and ear size. Silhouette, armor and
// team colour stay the same, so a unit still reads as one drilled body.
//
// DETERMINISM: rollHobgoblinLook(seed) depends only on the seed (SoldierView
// passes soldier.id via SoldierMeshFactory.setSeed), so a soldier keeps its
// look when the LOD tier rebuilds. No seed = random. APPEND new rolls only.
import { makeRng } from './GoblinLook.js';
import { CREST_DESIGNS, CREST_COLOURS, CREST_PLACE_COUNT } from './HobgoblinCrest.js';

// Olive skin targets blended with the team colour (see the body builders).
export const HOBGOBLIN_SKINS = [
  0x5a6a3a, 0x4f6034, 0x667545, 0x5d6440, 0x586f48,
  0x6a7440, 0x4a5c38, 0x5f7050, 0x6e7a4a, 0x546438,
  0x626a3a, 0x56684c
];
// Dark steel shades: plain, cool, light, brownish, bluish.
export const HOBGOBLIN_METALS = [0x50505a, 0x464650, 0x5c5c64, 0x4e4a46, 0x464d58];
// Team cloth brightness (multiplier on the team colour).
export const HOBGOBLIN_CLOTH_SHADES = [0.82, 0.70, 0.92];
export const HOBGOBLIN_HELMS = ['plain', 'crest', 'cheeks', 'spike'];
export const HOBGOBLIN_NOSES = [0.85, 1.0, 1.2];
export const HOBGOBLIN_EARS = [0.9, 1.0, 1.2];

export function rollHobgoblinLook(seed) {
  const rng = makeRng(seed === undefined || seed === null ? seed : ((seed ^ 0x40b60b11) >>> 0));
  const idx = (n) => Math.floor(rng() * n) % n;
  return {
    skin: idx(HOBGOBLIN_SKINS.length),
    metal: idx(HOBGOBLIN_METALS.length),
    cloth: idx(HOBGOBLIN_CLOTH_SHADES.length),
    // Half the line wears the plain issue helmet; the rest carry one fitting.
    helm: rng() < 0.5 ? 0 : 1 + idx(HOBGOBLIN_HELMS.length - 1),
    nose: idx(HOBGOBLIN_NOSES.length),
    ear: idx(HOBGOBLIN_EARS.length),
    // Family crest: design, colour and the one place it is worn (appended
    // rolls; see HobgoblinCrest). Counts mirror that module.
    crestDesign: idx(CREST_DESIGNS.length),
    crestColour: idx(CREST_COLOURS.length),
    crestPlace: idx(CREST_PLACE_COUNT)
  };
}
