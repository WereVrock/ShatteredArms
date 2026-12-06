// ===== src/render/mesh/HorseHeadT0.js =====
// Tier 0 (close-up) horse head for HorseBuilder. Replaces the three boxes
// (cranium, jaw, muzzle) with one faceted, squarish loft along the head's
// axis: a narrow poll, deep jowls, a straight nasal bridge and a slightly
// flared muzzle. Adds brow ridges, nostrils, a mouth line and a bridle
// (noseband, browband, cheek straps, bit rings). Ears and forelock stay in
// HorseBuilder.
//
// Returns colour-merge entries in MOUNT space (same frame and the same head
// anchor / pitch as the tier 1 head), already countershaded like the body.
import * as THREE from 'three';
import { partMatrix } from './MeshMerge.js';
import { colored, shadedPart } from './MountParts.js';
import { loftGeometry } from './BlockyHead.js';

const LEATHER = 0x2e1c10;
const IRON    = 0x8a8a86;

// Head-local frame: +Y runs down the head's axis from the cranium centre to
// the muzzle; -Z is the top of the head (forehead), +Z the underside (jaw).
const BASE = { hx: 0.056, hz: 0.075, c: 0.02 };

// [s, k, dz, ax, az]
const HEAD_RINGS = [
  [-0.085, 1, 0.000, 0.74, 0.68],
  [-0.050, 1, 0.008, 0.97, 0.94],
  [0.010, 1, 0.018, 1.00, 1.08],
  [0.065, 1, 0.012, 0.86, 0.88],
  [0.130, 1, 0.004, 0.75, 0.66]
];
const MUZZLE_RINGS = [
  [0.130, 1, 0.004, 0.75, 0.66],
  [0.185, 1, 0.006, 0.82, 0.70],
  [0.222, 1, 0.010, 0.62, 0.52]
];
const ALL = [...HEAD_RINGS, ...MUZZLE_RINGS.slice(1)];

// Half width, half depth and depth offset of the head at s.
function ringAt(s) {
  const pick = (r) => ({ hx: BASE.hx * r[3], hz: BASE.hz * r[4], dz: r[2] });
  if (s <= ALL[0][0]) return pick(ALL[0]);
  for (let i = 0; i < ALL.length - 1; i++) {
    const a = ALL[i];
    const b = ALL[i + 1];
    if (s >= a[0] && s <= b[0]) {
      const t = (s - a[0]) / (b[0] - a[0]);
      const A = pick(a);
      const B = pick(b);
      return {
        hx: A.hx + (B.hx - A.hx) * t,
        hz: A.hz + (B.hz - A.hz) * t,
        dz: A.dz + (B.dz - A.dz) * t
      };
    }
  }
  return pick(ALL[ALL.length - 1]);
}

// A thin strip lying on the head's surface from s0 to s1, built from quads.
// `place(s)` returns [x0, z0, x1, z1]: the strip's two edges at s.
function surfaceStrip(s0, s1, steps, place) {
  const pos = [];
  const edge = (s) => {
    const [x0, z0, x1, z1] = place(s);
    return [[x0, s, z0], [x1, s, z1]];
  };
  for (let i = 0; i < steps; i++) {
    const a = edge(s0 + (s1 - s0) * (i / steps));
    const b = edge(s0 + (s1 - s0) * ((i + 1) / steps));
    pos.push(...a[0], ...a[1], ...b[1], ...a[0], ...b[1], ...b[0]);
    pos.push(...a[0], ...b[1], ...a[1], ...a[0], ...b[0], ...b[1]); // both sides
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

// A closed band round the head at s (noseband, browband).
function band(s, width, grow) {
  const r0 = ringAt(s - width / 2);
  const r1 = ringAt(s + width / 2);
  return loftGeometry([
    [s - width / 2, 1, r0.dz, r0.hx / BASE.hx, r0.hz / BASE.hz],
    [s + width / 2, 1, r1.dz, r1.hx / BASE.hx, r1.hz / BASE.hz]
  ], { ...BASE, scale: grow, caps: false });
}

export function horseBlockyHeadEntries(C, look, { headY, headZ, pitch, white, eye, nostril }) {
  const M = partMatrix(0, headY, headZ, Math.PI / 2 + pitch, 0, 0);
  const local = (g, m) => {
    if (m) g.applyMatrix4(m);
    return g;
  };
  const e = [];
  const shade = (g, m) => e.push(shadedPart(local(g, m), M, C.top, C.side, C.belly));
  const part = (g, hex, m) => {
    local(g, m);
    g.applyMatrix4(M);
    e.push(colored(g, hex));
  };

  // Head and muzzle.
  shade(loftGeometry(HEAD_RINGS, BASE));
  part(loftGeometry(MUZZLE_RINGS, BASE), C.muzzle);

  // Brow ridges over the eyes, eyes, and the cheek plate of the jaw.
  for (const side of [-1, 1]) {
    const r = ringAt(-0.01);
    shade(new THREE.BoxGeometry(0.022, 0.05, 0.016),
      partMatrix(side * (r.hx - 0.004), -0.012, r.dz - r.hz * 0.62));
    part(new THREE.BoxGeometry(0.014, 0.028, 0.02), eye,
      partMatrix(side * (r.hx + 0.002), 0.0, r.dz - r.hz * 0.4));
    const j = ringAt(0.03);
    shade(new THREE.BoxGeometry(0.014, 0.07, 0.05),
      partMatrix(side * (j.hx - 0.002), 0.03, j.dz + j.hz * 0.45, 0, 0, 0));
  }

  // Nostrils on the front of the muzzle, mouth line underneath.
  for (const side of [-1, 1]) {
    part(new THREE.BoxGeometry(0.016, 0.012, 0.022), nostril,
      partMatrix(side * 0.022, 0.222, 0.0));
  }
  {
    const r = ringAt(0.2);
    part(new THREE.BoxGeometry(r.hx * 2 + 0.004, 0.05, 0.004), nostril,
      partMatrix(0, 0.195, r.dz + r.hz * 0.45));
  }

  // Blaze: a strip down the forehead and nose.
  if (look.blaze) {
    part(surfaceStrip(-0.05, 0.215, 8, (s) => {
      const r = ringAt(s);
      const w = 0.016 - 0.006 * Math.max(0, s) / 0.215;
      const z = r.dz - r.hz - 0.0015;
      return [-w, z, w, z];
    }), white);
  }

  // Bridle: noseband, browband, a cheek strap down each side, bit rings.
  part(band(0.12, 0.018, 1.05), LEATHER);
  part(band(-0.062, 0.014, 1.06), LEATHER);
  for (const side of [-1, 1]) {
    part(surfaceStrip(-0.062, 0.12, 6, (s) => {
      const r = ringAt(s);
      const x = side * (r.hx + 0.002);
      const z = r.dz - 0.008;
      return [x, z - 0.007, x, z + 0.007];
    }), LEATHER);
    const r = ringAt(0.175);
    part(new THREE.BoxGeometry(0.008, 0.024, 0.024), IRON,
      partMatrix(side * (r.hx + 0.006), 0.175, r.dz + r.hz * 0.55));
  }
  return e;
}
