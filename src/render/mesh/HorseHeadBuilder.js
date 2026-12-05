// Standalone horse head + neck stub, centred at the origin. Used as the
// cavalry accent on the army-bar unit icon (see UnitIconComposer, which
// rotates it 90° around Y so the muzzle points screen-right).
//
// Faces +Z in local space — the horse's forward axis, matching the live
// mount. Muzzle to +Z, mane on the back, ears on top.
//
// Matches the live mount's look (HorseBuilder): countershaded coat, lighter
// muzzle, dark mane and ears, eyes and nostrils. One vertex-coloured mesh.
// Geometry and material are cached (see MeshCache.js).
import * as THREE from 'three';
import { cachedGeometry, cachedMaterial } from './MeshCache.js';
import { mergeColoredGeometries, partMatrix } from './MeshMerge.js';
import { colored, shadedPart, addTaper } from './MountParts.js';

const COAT_TOP   = 0x3f2717;
const COAT_SIDE  = 0x4a2f1a;
const COAT_BELLY = 0x6a4b30;
const MUZZLE     = 0x5c3d26;
const POINTS     = 0x20140a;
const EYE        = 0x0a0705;
const NOSTRIL    = 0x1c120c;

export function createHorseHead() {
  const group = new THREE.Group();

  const mat = cachedMaterial('horseHead.vcMat', () =>
    new THREE.MeshLambertMaterial({ vertexColors: true }));

  const geo = cachedGeometry('horseHead.v2.geo', () => {
    const e = [];
    const shade = (g, m) => e.push(shadedPart(g, m, COAT_TOP, COAT_SIDE, COAT_BELLY));
    const part = (g, hex, m) => e.push(colored(g, hex, m));

    // Neck stub dropping down and back from under the head.
    shade(new THREE.CylinderGeometry(0.09, 0.12, 0.30, 8),
      partMatrix(0, -0.14, -0.10, 0.55, 0, 0));

    // Skull block + cheek/jaw.
    shade(new THREE.BoxGeometry(0.16, 0.18, 0.34),
      partMatrix(0, 0.03, 0.03, 0.25, 0, 0));
    shade(new THREE.BoxGeometry(0.15, 0.08, 0.22),
      partMatrix(0, -0.06, 0.10, 0.25, 0, 0));

    // Muzzle: narrower, lighter, tipped slightly down.
    part(new THREE.BoxGeometry(0.11, 0.12, 0.16), MUZZLE,
      partMatrix(0, -0.03, 0.24, 0.3, 0, 0));

    for (const side of [-1, 1]) {
      // Nostrils at the muzzle tip.
      part(new THREE.BoxGeometry(0.025, 0.025, 0.02), NOSTRIL,
        partMatrix(side * 0.03, -0.01, 0.32, 0.3, 0, 0));
      // Eyes on the sides of the skull.
      part(new THREE.BoxGeometry(0.02, 0.03, 0.04), EYE,
        partMatrix(side * 0.082, 0.06, 0.10, 0.25, 0, 0));
      // Ears.
      addTaper(e, [side * 0.055, 0.13, -0.07], 0.10, 0.03, 0.005, 4,
        0.15, -side * 0.1, POINTS);
    }

    // Mane strip running up the back of the neck + forelock.
    part(new THREE.BoxGeometry(0.05, 0.06, 0.26), POINTS,
      partMatrix(0, 0.13, -0.11, 0.55, 0, 0));
    part(new THREE.BoxGeometry(0.045, 0.05, 0.05), POINTS,
      partMatrix(0, 0.14, 0.06, 0.25, 0, 0));

    return mergeColoredGeometries(e);
  });
  group.add(new THREE.Mesh(geo, mat));

  return group;
}