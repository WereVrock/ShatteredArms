// ===== src/render/mesh/GoblinHide.js =====
// A scrap of hide slung over ONE shoulder of the goblin's chest (pivot-local
// space, like the other chest pieces). A partial lathe that follows the torso
// profile, with a ragged hem that hangs lower toward the back, so the chest is
// not a symmetric outfit. Vertex-coloured: grime and fur-dark tips baked in.
import * as THREE from 'three';
import { gridGeometry, folds, tatter } from './GoblinCloth.js';
import { profileRadiusAt } from './GoblinRags.js';

// side: +1 / -1, the shoulder it covers.
export function buildHideGeometry(profile, side) {
  const top = profile[profile.length - 1].y;
  const centre = side * Math.PI * 0.5;            // over the shoulder
  const span = 1.05;                              // rad each side of the centre
  return gridGeometry(14, 6, (u, v) => {
    const phi = centre + (u - 0.5) * 2 * span;
    const back = Math.max(0, -Math.cos(phi));     // 1 at the back
    const hem = tatter(phi * 2.0, 0.9);
    const y = top * (0.97 - 0.52 * v) - v * v * top * (0.10 * back + 0.10 * hem);
    const pad = 0.013 + 0.014 * v + 0.006 * folds(phi * 2 + v * 3, 0.5);
    const r = profileRadiusAt(profile, Math.max(0.02, Math.min(top * 0.97, y))) + pad;
    return [r * Math.sin(phi), y, r * Math.cos(phi)];
  }, (u, v) => {
    const f = folds(u * 5 + v * 2, 1.7);
    return Math.max(0.5, Math.min(1, 0.96 - 0.34 * v * v + 0.10 * f));
  });
}
