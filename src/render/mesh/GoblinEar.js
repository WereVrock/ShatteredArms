// ===== src/render/mesh/GoblinEar.js =====
// An anatomical goblin ear: a long pointed pinna made of the parts a real ear
// has. A thick rolled rim (helix) follows the outline up to the tip; inside it
// a thin sheet dips into a bowl (concha); an inner ridge (antihelix) with a
// lower branch rises through the bowl; a small tragus guards the canal at the
// root and a fleshy lobe hangs at the bottom. The whole ear sweeps outward
// toward the tip.
//
// Local frame: +Y runs from the root (buried in the head) to the tip, Z is the
// width, X the rim's outward height (sign = cupSign). Smooth at every tier,
// like the nose. Called from GoblinLook.buildHeadGeometry.
import * as THREE from 'three';
import { mergeGeometries } from './MeshMerge.js';

// Outline in [z (x half-width), y (x length)]; the tip is the point at y 1.
const OUTLINE = [
  [-0.72, 0.00], [-0.95, 0.16], [-1.00, 0.36], [-0.80, 0.60], [-0.45, 0.82],
  [-0.12, 0.95], [0.02, 1.00], [0.12, 0.86], [0.38, 0.64], [0.78, 0.44],
  [1.00, 0.22], [0.80, 0.02], [0.05, -0.05]
];
const BOWL_CENTRE = [0.05, 0.36];
const RING_COUNT = 4;
const SAMPLES = 44;

function tube(points, radius, segs) {
  const curve = new THREE.CatmullRomCurve3(points, false, 'centripetal');
  return new THREE.TubeGeometry(curve, segs, radius, 6, false);
}

// cupSign: +1 / -1 picks which face the bowl opens toward (mirror per side).
export function buildEarGeometry(len, width, cupSign) {
  const rimX = cupSign * width * 0.28;
  const rimR = width * 0.16;
  const at = (z, y, x) => new THREE.Vector3(x, y * len, z * width);
  const parts = [];

  // Rim: a closed curve round the outline.
  const outline = new THREE.CatmullRomCurve3(
    OUTLINE.map(([z, y]) => at(z, y, rimX)), true, 'centripetal');
  parts.push(new THREE.TubeGeometry(outline, 40, rimR, 6, true));

  // Sheet: rings from the bowl centre out to the rim, dished in the middle.
  // Two layers (front and back) so it is solid from either side.
  const ring = outline.getSpacedPoints(SAMPLES).slice(0, SAMPLES);
  const c = at(BOWL_CENTRE[0], BOWL_CENTRE[1], 0);
  const layer = (dx, flip) => {
    const pos = [];
    for (let r = 0; r <= RING_COUNT; r++) {
      const s = r / RING_COUNT;
      const x = rimX * (0.30 + 0.70 * s * s) + dx;
      for (const p of ring) pos.push(x, c.y + (p.y - c.y) * s, c.z + (p.z - c.z) * s);
    }
    const idx = [];
    for (let r = 0; r < RING_COUNT; r++) {
      for (let i = 0; i < SAMPLES; i++) {
        const a = r * SAMPLES + i, b = r * SAMPLES + (i + 1) % SAMPLES;
        const cc = (r + 1) * SAMPLES + i, d = (r + 1) * SAMPLES + (i + 1) % SAMPLES;
        if (flip) idx.push(a, b, cc, b, d, cc); else idx.push(a, cc, b, b, cc, d);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    return g;
  };
  const front = layer(0, cupSign > 0);
  const back = layer(-Math.abs(rimX) * 0.42 * cupSign, cupSign < 0);
  parts.push(front, back);

  // Antihelix: the inner ridge, with a lower branch (crus) into the bowl.
  const ax = rimX * 0.72;
  parts.push(tube([at(-0.62, 0.20, ax), at(-0.42, 0.40, ax), at(-0.08, 0.56, ax),
    at(0.30, 0.60, ax)], rimR * 0.62, 14));
  parts.push(tube([at(-0.66, 0.36, ax), at(-0.36, 0.34, ax), at(-0.04, 0.28, ax)], rimR * 0.5, 10));

  // Tragus (nub in front of the canal) and lobe (fleshy bottom).
  const nub = new THREE.SphereGeometry(1, 8, 6);
  nub.scale(width * 0.15, len * 0.045, width * 0.17);
  nub.translate(rimX * 0.8, len * 0.10, -width * 0.62);
  parts.push(nub);
  const lobe = new THREE.SphereGeometry(1, 10, 8);
  lobe.scale(width * 0.12, len * 0.085, width * 0.30);
  lobe.translate(rimX * 0.2, len * 0.02, width * 0.30);
  parts.push(lobe);

  // Sweep: the tip curls outward, the way a goblin's ears flick up and out.
  for (const g of parts) {
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const u = Math.max(0, p.getY(i) / len);
      p.setX(i, p.getX(i) + cupSign * 0.12 * len * u * u);
    }
    g.computeVertexNormals();
  }
  return mergeGeometries(parts.map((geometry) => ({ geometry })));
}
