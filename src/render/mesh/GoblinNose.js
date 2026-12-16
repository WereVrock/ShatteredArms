// ===== src/render/mesh/GoblinNose.js =====
// Goblin nose and nostrils (common/elite goblins and slaves, via GoblinLook).
// Nose frame: +Y along the nose, +Z the underside; GoblinLook places it with
// noseFrame(). The base sits deep inside the head, so the visible nose only
// starts where it leaves the face (noseStart): the whole profile is measured
// from there, not from the buried base.
//
// Shape: one continuous taper, thickest where it leaves the face, thinning to a
// rounded, slightly drooping tip (no bulb). Cross-section: narrow bony ridge on
// top (dorsum) over a wider, flatter underside. Right at the face the lower
// sides swell into the nostril wings (alae), lobes standing out past the
// bridge; the dark nostril openings lie on their undersides (separate mesh,
// own dark material). A faint dorsal hump sits over the bone/cartilage join.
import * as THREE from 'three';
import { mergeGeometries, partMatrix } from './MeshMerge.js';

const NOSE_ROOT_Y = 0.0285;
const BLOCKY_FACE_Z = 0.111;

// [u along the visible nose, size factor, width factor]
const NOSE_RINGS = [
  [0.00, 1.15, 1.00], [0.18, 1.00, 0.96], [0.40, 0.86, 0.90], [0.62, 0.74, 0.86],
  [0.82, 0.62, 0.84], [0.94, 0.50, 0.84], [0.99, 0.32, 0.8], [1.00, 0.12, 0.8]
];
// Rings sampled along the visible nose (denser at the wings and the tip).
const SAMPLES = [0, 0.05, 0.11, 0.18, 0.26, 0.36, 0.48, 0.61, 0.74, 0.86, 0.94, 0.985, 1];
const DROOP = 0.12;
const WIDTH_K = 0.78; // narrower overall: a goblin's nose, not a dwarf's
const NOSTRIL_U = 0.15;
const NOSTRIL_ANGLE = 0.72; // off the underside midline, toward each wing

const smooth01 = (a, b, x) => { const u = Math.min(1, Math.max(0, (x - a) / (b - a))); return u * u * (3 - 2 * u); };

function ringAt(u) {
  for (let i = 0; i < NOSE_RINGS.length - 1; i++) {
    const a = NOSE_RINGS[i];
    const b = NOSE_RINGS[i + 1];
    if (u <= b[0]) {
      const f = (u - a[0]) / (b[0] - a[0]);
      return [a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f];
    }
  }
  const e = NOSE_RINGS[NOSE_RINGS.length - 1];
  return [e[1], e[2]];
}

// p: GoblinLook variantParams; R: head radius; faceDepthK: the head's depth
// scale (blocky helmeted heads use the stock 1).
export function noseFrame(p, R) {
  // Always on the midline: p.noseX (sideways drift) is deliberately ignored.
  return partMatrix(0, NOSE_ROOT_Y, R - 0.11, Math.PI / 2 + p.noseTilt, 0, 0);
}

// Fraction of the nose length still inside the head (where the face is).
function noseStart(p, R, blocky, faceDepthK) {
  const faceZ = (blocky ? BLOCKY_FACE_Z : R) * faceDepthK + 0.006;
  const t0 = (faceZ - (R - 0.11)) / (p.noseLen * Math.cos(p.noseTilt));
  return Math.min(0.75, Math.max(0, t0));
}

function surface(p, t0, u, ang) {
  const L = p.noseLen;
  const [k, w] = ringAt(u);
  const sn = Math.sin(ang);
  const cs = Math.cos(ang);
  const s = p.noseRad * k;
  let x, z;
  if (sn < 0) {
    // Upper half: sides lean in to a narrow ridge, faint hump a third along.
    const ridge = 0.42 + 0.12 * u;
    const hump = p.noseRad * 0.12 * Math.exp(-(((u - 0.32) / 0.14) ** 2));
    x = cs * s * w * WIDTH_K * (1 - ridge * -sn);
    z = sn * (s * 0.92 + hump);
  } else {
    // Lower half: flatter, wider; wings at the lower corners near the face.
    const ala = 0.40 * (1 - smooth01(0.08, 0.36, u));
    const corner = Math.sqrt(Math.abs(cs)) * Math.sqrt(sn);
    x = cs * s * w * WIDTH_K * (1 + ala * corner);
    z = sn * s * (0.80 + 0.18 * u + 0.25 * ala * corner);
  }
  const vis = L * (1 - t0);
  return [x, L * t0 + vis * u, vis * DROOP * u * u + z];
}

export function buildNoseGeometry(p, R, blocky, faceDepthK) {
  const t0 = noseStart(p, R, blocky, faceDepthK);
  const sides = 14;
  const ring = (u, along) => {
    for (let i = 0; i < sides; i++) {
      const v = surface(p, t0, u, (i / sides) * Math.PI * 2);
      if (along !== undefined) v[1] = along;
      pos.push(...v);
    }
  };
  const pos = [];
  ring(0, 0); // buried base, same section as where it leaves the face
  for (const u of SAMPLES) ring(u);
  const rings = SAMPLES.length + 1;
  const idx = [];
  for (let r = 0; r < rings - 1; r++) {
    for (let i = 0; i < sides; i++) {
      const a = r * sides + i;
      const b = r * sides + ((i + 1) % sides);
      idx.push(a, a + sides, b, b, a + sides, b + sides);
    }
  }
  // Close the tip with an apex just past the last ring.
  const apex = pos.length / 3;
  pos.push(0, p.noseLen * 1.004, p.noseLen * (1 - t0) * DROOP);
  const last = (rings - 1) * sides;
  for (let i = 0; i < sides; i++) idx.push(last + i, apex, last + ((i + 1) % sides));
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  // Smooth at every tier (a faceted close-up nose looked worse than tier 1's);
  // the blocky head merges non-indexed, so hand it a non-indexed copy.
  g.computeVertexNormals();
  return blocky ? g.toNonIndexed() : g;
}

// Two dark nostril openings on the wings' undersides, head-local space.
export function buildNostrilGeometry(p, R, blocky, faceDepthK) {
  const t0 = noseStart(p, R, blocky, faceDepthK);
  const frame = noseFrame(p, R);
  const entries = [];
  for (const side of [-1, 1]) {
    const g = new THREE.SphereGeometry(p.noseRad * 0.34, 10, 5);
    g.scale(0.8, 1.5, 0.35);
    const a = NOSTRIL_ANGLE;
    const [x, y, z] = surface(p, t0, NOSTRIL_U, Math.PI / 2 - side * a);
    entries.push({
      geometry: g,
      matrix: frame.clone().multiply(partMatrix(x, y, z, 0, side * a, 0))
    });
  }
  return mergeGeometries(entries);
}
