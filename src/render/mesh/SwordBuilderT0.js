// ===== src/render/mesh/SwordBuilderT0.js =====
// Tier 0 (close-up) standard sword. Same frame and length as createSword
// (built along +Z, mesh at (0.22, 0.65, 0), blade spans z 0.10..0.82), and
// still chunky and boxy, but with real parts: a bevelled blade with a fuller
// and a chamfered point, a crossguard with end blocks, a wrapped grip and a
// faceted pommel. One vertex-coloured, flat-shaded mesh, one draw call.
import * as THREE from 'three';
import { cachedGeometry, cachedMaterial } from './MeshCache.js';
import { mergeColoredGeometries, partMatrix, paint } from './MeshMerge.js';
import { flat } from './BlockyHead.js';

const BLADE_COLOR  = 0xc4c9ce;
const FULLER_COLOR = 0x8d939a;
const GUARD_COLOR  = 0x6b6258;
const GRIP_COLOR   = 0x4a3018;
const WRAP_COLOR   = 0x2a1a0e;
const POMMEL_COLOR = 0x6b6258;

export function createSwordT0() {
  const geo = cachedGeometry('sword.t0.mergedGeo', buildMergedSword);
  const mat = cachedMaterial('sword.t0.mergedMat', () =>
    new THREE.MeshLambertMaterial({ vertexColors: true }));
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(0.22, 0.65, 0);
  return mesh;
}

// Blade: a flat hexagon section (thick in the middle, thin at the edges) lofted
// along +Z. Width runs along Y, like the old box. The tip is cut short with a
// chamfer instead of coming to a needle.
const POINTED_STATIONS = [
  // z, half width (y), half thickness scale
  [0.10, 0.060, 1.00],
  [0.64, 0.060, 1.00],
  [0.74, 0.048, 0.80],
  [0.81, 0.020, 0.45]
];

// Rectangular blade: full width right up to a square end whose edges are only
// bevelled (everyone but humans, elves and goblins; see WeaponViewFactory).
const RECT_STATIONS = [
  [0.10, 0.062, 1.00],
  [0.76, 0.062, 1.00],
  [0.80, 0.054, 0.70]
];

function bladeGeometry(stations = POINTED_STATIONS) {
  const T = 0.025; // half thickness (x)
  const section = (w, t) => [
    [0, w], [T * t, w * 0.5], [T * t, -w * 0.5], [0, -w], [-T * t, -w * 0.5], [-T * t, w * 0.5]
  ];
  const rings = stations.map(([z, w, t]) => ({ z, p: section(w, t) }));
  const pos = [];
  const tri = (a, b, c, hint) => {
    const n = [
      (b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1]),
      (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]),
      (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
    ];
    if (n[0] * hint[0] + n[1] * hint[1] + n[2] * hint[2] < 0) [b, c] = [c, b];
    pos.push(...a, ...b, ...c);
  };
  for (let r = 0; r < rings.length - 1; r++) {
    for (let i = 0; i < 6; i++) {
      const j = (i + 1) % 6;
      const a0 = [rings[r].p[i][0], rings[r].p[i][1], rings[r].z];
      const a1 = [rings[r].p[j][0], rings[r].p[j][1], rings[r].z];
      const b0 = [rings[r + 1].p[i][0], rings[r + 1].p[i][1], rings[r + 1].z];
      const b1 = [rings[r + 1].p[j][0], rings[r + 1].p[j][1], rings[r + 1].z];
      const hint = [(a0[0] + a1[0]) / 2, (a0[1] + a1[1]) / 2, 0];
      tri(a0, a1, b1, hint);
      tri(a0, b1, b0, hint);
    }
  }
  const cap = (ring, dirZ) => {
    const c = [0, 0, ring.z];
    for (let i = 0; i < 6; i++) {
      const j = (i + 1) % 6;
      tri(c, [ring.p[i][0], ring.p[i][1], ring.z], [ring.p[j][0], ring.p[j][1], ring.z], [0, 0, dirZ]);
    }
  };
  cap(rings[0], -1);
  cap(rings[rings.length - 1], 1);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

// Straight, rectangular-bladed sword (dwarf, orc, hobgoblin, skeleton, goblin
// elite). `scale` shrinks it for the goblin-sized elite.
export function createRectSwordT0(scale = 1) {
  const geo = cachedGeometry('sword.t0.rectGeo', () => buildMergedSword(true));
  const mat = cachedMaterial('sword.t0.mergedMat', () =>
    new THREE.MeshLambertMaterial({ vertexColors: true }));
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(0.22, 0.65, 0);
  mesh.scale.setScalar(scale);
  return mesh;
}

function buildMergedSword(rect = false) {
  const entries = [];
  const add = (geometry, color, matrix) =>
    entries.push({ geometry: paint(geometry, color), matrix });

  add(bladeGeometry(rect ? RECT_STATIONS : POINTED_STATIONS), BLADE_COLOR);

  // Fuller: a darker strip down each face of the blade, a hair proud of it.
  add(rect
    ? new THREE.BoxGeometry(0.0525, 0.03, 0.56)
    : new THREE.BoxGeometry(0.0525, 0.026, 0.46), FULLER_COLOR, partMatrix(0, 0, rect ? 0.42 : 0.36));

  // Crossguard: a bar with a block on each end.
  add(new THREE.BoxGeometry(0.052, 0.27, 0.034), GUARD_COLOR, partMatrix(0, 0, 0.098));
  for (const s of [-1, 1]) {
    add(new THREE.BoxGeometry(0.06, 0.04, 0.05), GUARD_COLOR, partMatrix(0, s * 0.135, 0.098));
  }

  // Grip: eight-sided, with three dark wraps.
  add(flat(new THREE.CylinderGeometry(0.027, 0.027, 0.14, 8).rotateX(Math.PI / 2)),
    GRIP_COLOR, partMatrix(0, 0, 0.02));
  for (const z of [-0.028, 0.02, 0.068]) {
    add(flat(new THREE.CylinderGeometry(0.0305, 0.0305, 0.016, 8).rotateX(Math.PI / 2)),
      WRAP_COLOR, partMatrix(0, 0, z));
  }

  // Pommel: two boxes, one turned 45 degrees, so it reads as a cut gem.
  add(new THREE.BoxGeometry(0.06, 0.06, 0.05), POMMEL_COLOR, partMatrix(0, 0, -0.06));
  add(new THREE.BoxGeometry(0.06, 0.06, 0.05), POMMEL_COLOR, partMatrix(0, 0, -0.06, 0, 0, Math.PI / 4));

  return mergeColoredGeometries(entries);
}
