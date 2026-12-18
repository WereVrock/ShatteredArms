// ===== src/render/mesh/GoblinFace.js =====
// Per-goblin FACE details, so two goblins with the same head variant still do
// not share a face: eye spacing / size / slant / colour, a blind eye, a mouth
// (width, crook, droop), tusks (none, pair, one, broken) and a scar.
//
// One extra vertex-coloured mesh per head (eyes only at tier 0, where the
// head has eyes; everything else at all tiers). Geometries are cached by the
// quantised face key, so a whole army shares a few dozen small meshes.
//
// DETERMINISM: rollGoblinFace(seed) uses its OWN salt, so it never shifts the
// rolls in rollGoblinLook. APPEND new rolls only.
import * as THREE from 'three';
import { makeRng } from './GoblinLook.js';
import { mergeColoredGeometries, paint, partMatrix } from './MeshMerge.js';
import { flat, goblinBrowSurfaceZ } from './BlockyHead.js';

const EYE_COLORS = [0xd8c63a, 0xe0a030, 0xc8d84a, 0xd8d0a8, 0xe07a20];
const MILKY = 0xd4d8cc;
const MOUTH = 0x2b1a14;
const TUSK = 0xd8ccaa;
const SCAR = 0x5a2a22;
const SPACINGS = [0.026, 0.032, 0.039];
const SIZES = [0.8, 1.0, 1.3];
const TILTS = [-0.1, 0.12, 0.3, 0.5];
const BROW = 0x2c3818;
const SOCKET = 0x26331b;
const PUPIL = 0x120d08;
const LID = 0x3d5230;
const PAINTS = [0xd8d2b8, 0xb08a2a, 0x24241e]; // bone white, ochre, soot
const WART_LIGHT = 0x8c8a52;
const WART_DARK = 0x4c4429;

// A scaled, moved, painted ellipsoid in eye-local space (x along the lids).
function blob(rx, ry, rz, x, y, z, color, rotZ = 0) {
  const g = new THREE.SphereGeometry(1, 10, 7);
  g.scale(rx, ry, rz);
  if (rotZ) g.rotateZ(rotZ);
  g.translate(x, y, z);
  return paint(g, color);
}

// One eye: a dark socket, a half-sunk eyeball, a slit pupil and a heavy upper
// lid that covers part of the ball (more with a thick brow). A blind eye is
// milky with no pupil and a drooping lid.
function eyeParts(k, blind, color, lidLevel) {
  const lid = 0.0035 + lidLevel * 0.002 + (blind ? 0.002 : 0);
  const parts = [
    blob(0.0175 * k, 0.0125 * k, 0.005, 0, -0.0005, 0.0005, SOCKET),
    blob(0.0128 * k, 0.0092 * k, 0.0075, 0, 0, 0.0014, blind ? MILKY : color)
  ];
  if (!blind) parts.push(blob(0.0022, 0.0082 * k, 0.0022, 0.0006, 0, 0.0082, PUPIL));
  else parts.push(blob(0.004, 0.0035, 0.0018, -0.003, -0.002, 0.0086, 0xb8bcae));
  parts.push(blob(0.0148 * k, 0.0062 * k, 0.0082, 0, 0.0075 * k - lid * 0.3 + 0.0006, 0.0021, LID, 0));
  parts.push(blob(0.0140 * k, 0.0034 * k, 0.0078, 0, -0.0078 * k, 0.0017, LID));
  return parts;
}

export function rollGoblinFace(seed) {
  const rng = makeRng(seed === undefined || seed === null ? seed : (seed ^ 0x4f1c9a27) >>> 0);
  const idx = (n) => Math.min(n - 1, Math.floor(rng() * n));
  const eyeSpacing = idx(SPACINGS.length);
  const eyeSize = idx(SIZES.length);
  const eyeTilt = idx(TILTS.length);
  const eyeColor = idx(EYE_COLORS.length);
  const blindRoll = rng();
  const blind = blindRoll < 0.07 ? -1 : blindRoll < 0.14 ? 1 : 0;
  const mouthWide = idx(3);   // 0.034 / 0.05 / 0.066
  const mouthCrook = idx(5);  // slope -2..2 (x 0.12 rad)
  const mouthY = idx(2);
  const tuskRoll = rng();
  const tusks = tuskRoll < 0.30 ? 0 : tuskRoll < 0.58 ? 1 : tuskRoll < 0.72 ? 2
    : tuskRoll < 0.86 ? 3 : 4;
  const scarRoll = rng();
  const scar = scarRoll < 0.62 ? 0 : scarRoll < 0.81 ? -1 : 1; // side of face
  const scarAngle = idx(3);
  // Appended: brows, cheek paint, warts (the visible upper face; the chin
  // sinks into the hunched torso, so the mouth and tusks rarely show).
  const browSlant = idx(5);
  const browThick = idx(2);
  const paintRoll = rng();
  const paint = paintRoll < 0.55 ? 0 : paintRoll < 0.70 ? 1 : paintRoll < 0.85 ? 2 : 3;
  const paintColor = idx(3);
  const paintSide = rng() < 0.5 ? -1 : 1;
  const wartCount = idx(4);
  const warts = [];
  for (let i = 0; i < 3; i++) {
    const wx = idx(5);
    const wy = idx(5);
    if (i < wartCount) warts.push(wx * 5 + wy);
  }
  return {
    browSlant, browThick, paint, paintColor, paintSide, warts,
    eyeSpacing, eyeSize, eyeTilt, eyeColor, blind,
    mouthWide, mouthCrook, mouthY, tusks, scar, scarAngle
  };
}

// Front surface height of the head at (x, y), head-local, for each head kind.
function surfaceZ(blocky, x, y) {
  if (blocky) {
    // Flat front face down to the cheek, then the jaw pulls back (ring table
    // in BlockyHead.js: 0.111 at y -0.05, ~0.093 at y -0.11).
    if (y >= 0.01) return 0.112 - ((y - 0.01) / 0.045) * 0.010;
    return y >= -0.05 ? 0.111 : 0.111 + ((y + 0.05) / 0.06) * 0.0184;
  }
  const R = 0.13;
  const q = 1 - (x / R) ** 2 - (y / (R * 0.91)) ** 2;
  return R * Math.sqrt(Math.max(q, 0.05));
}

function faceKey(f, blocky, brow) {
  return [blocky ? (brow ? 'b' : 'h') : 's', f.eyeSpacing, f.eyeSize, f.eyeTilt, f.eyeColor, f.blind,
    f.mouthWide, f.mouthCrook, f.mouthY, f.tusks, f.scar, f.scarAngle,
    f.browSlant, f.browThick, f.paint, f.paintColor, f.paintSide, f.warts.join('_')].join('.');
}

function box(w, h, d, x, y, z, rx, ry, rz, color) {
  return { geometry: paint(new THREE.BoxGeometry(w, h, d), color), matrix: partMatrix(x, y, z, rx, ry, rz) };
}

export function faceKeyOf(f, blocky, brow = true) { return faceKey(f, blocky, brow); }

export function buildGoblinFaceGeometry(f, blocky, brow = true) {
  const entries = [];

  if (blocky) {
    const sx = SPACINGS[f.eyeSpacing];
    const k = SIZES[f.eyeSize];
    for (const side of [-1, 1]) {
      const rot = partMatrix(side * sx, 0.006, 0.1105, 0, 0, side * TILTS[f.eyeTilt]);
      for (const part of eyeParts(k, f.blind === side, EYE_COLORS[f.eyeColor], f.browThick)) {
        entries.push({ geometry: part, matrix: rot });
      }
    }
  }

  // Brows: dark slanted marks on the brow ridge's front face (which exists
  // on bare heads only); slant sets the mood, furious to sorrowful.
  if (blocky && brow) {
    const sx = SPACINGS[f.eyeSpacing];
    const slant = (f.browSlant - 2) * 0.16;
    const th = [0.006, 0.010][f.browThick];
    for (const side of [-1, 1]) {
      entries.push(box(0.032, th, 0.004, side * sx, 0.034, goblinBrowSurfaceZ(side * sx) + 0.001,
        0, 0, side * (0.22 + slant) * -1, BROW));
    }
  }

  // Cheek paint under the eyes.
  if (f.paint !== 0) {
    const col = PAINTS[f.paintColor];
    const sd = f.paintSide;
    const zAt = (x, y) => surfaceZ(blocky, x, y) + 0.001;
    if (f.paint === 1) {
      for (const dx of [0.034, 0.046]) {
        entries.push(box(0.006, 0.032, 0.005, sd * dx, -0.036, zAt(sd * dx, -0.036), 0, 0, sd * 0.2, col));
      }
    } else if (f.paint === 2) {
      entries.push(box(0.118, 0.014, 0.005, 0, -0.026, zAt(0, -0.026), 0, 0, 0, col));
    } else {
      for (const side of [-1, 1]) {
        entries.push(box(0.012, 0.012, 0.005, side * 0.036, -0.022, zAt(side * 0.036, -0.022), 0, 0, 0.78, col));
      }
    }
  }

  // Warts / pocks: small lumps, lighter or darker than the skin.
  f.warts.forEach((w, i) => {
    const wx = (Math.floor(w / 5) - 2) * 0.02;
    const wy = 0.05 - (w % 5) * 0.02;
    // A low round bump half sunk into the skin (a rotated box read as a cube).
    const r = 0.0045 + (i % 2) * 0.0015;
    const g = new THREE.SphereGeometry(r, blocky ? 6 : 8, blocky ? 4 : 5);
    g.scale(1, 0.9, 0.55);
    entries.push({
      geometry: paint(blocky ? flat(g) : g, i % 2 ? WART_DARK : WART_LIGHT),
      matrix: partMatrix(wx, wy, surfaceZ(blocky, wx, wy) - r * 0.1, 0, 0, 0)
    });
  });

  // Mouth: a dark slit, crooked and set at its own height.
  const mw = [0.030, 0.042, 0.054][f.mouthWide];
  const my = [-0.100, -0.118][f.mouthY];
  const slope = (f.mouthCrook - 2) * 0.12;
  entries.push(box(mw, 0.007, 0.006, 0, my, surfaceZ(blocky, 0, my) + 0.001, 0, 0, slope, MOUTH));

  // Tusks up from the lower jaw.
  const tuskLen = f.tusks === 4 ? 0.058 : 0.038;
  const tuskAt = (side, len) => {
    const x = side * 0.026;
    const y = my - 0.012;
    const tilt = 0.30;
    const cone = flat(new THREE.ConeGeometry(0.0095, len, 4));
    return {
      geometry: paint(cone, TUSK),
      matrix: partMatrix(
        x + side * 0.004, y + (len / 2) * Math.cos(tilt),
        surfaceZ(blocky, x, y) + (len / 2) * Math.sin(tilt) - 0.002,
        tilt, 0, -side * 0.12)
    };
  };
  if (f.tusks === 1 || f.tusks === 4) entries.push(tuskAt(-1, tuskLen), tuskAt(1, tuskLen));
  else if (f.tusks === 2) entries.push(tuskAt(-1, tuskLen));
  else if (f.tusks === 3) entries.push(tuskAt(1, 0.022)); // snapped off

  // Scar: a thin dark slash across one cheek / brow, tilted per goblin.
  if (f.scar !== 0 || f.blind !== 0) {
    const side = f.scar !== 0 ? f.scar : f.blind;
    const ang = [0.6, 0.95, 1.25][f.scarAngle] * -side;
    const sy = f.blind !== 0 && f.scar === 0 ? 0.008 : 0.0;
    const x = side * 0.03;
    const z = surfaceZ(blocky, x, sy) + 0.003;
    entries.push(box(0.066, 0.0075, 0.005, x, sy, z, 0, 0, ang, SCAR));
  }

  return mergeColoredGeometries(entries);
}
