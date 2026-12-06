// ===== src/render/mesh/SkeletonBodyT0.js =====
// Tier 0 (close-up) skeleton. Same contract and proportions as
// SkeletonBodyBuilder (bone material per instance, HP-tinted; shared legs;
// team sash), but with the parts a skeleton actually has:
//   - a faceted, squarish skull: cranium, deep sockets, nose cavity and a
//     jaw block with a row of teeth
//   - a spine of stacked vertebrae, a neck, collarbones and shoulder blocks
//   - a ribcage of open rib loops and a breastbone
//   - a pelvis with two hip wings and a sacrum
//   - plain square bone legs (no knee, no foot). Same pivots and lengths as
//     the shared legs, so the walk-pose bake and the mounted straddle work.
// All bone parts merge into one mesh; sockets and cavities into a second.
// Every Y value is an offset from LEG_HIP_Y, like the standard builder.
import * as THREE from 'three';
import { LEG_HIP_Y, THIGH_LENGTH, SHIN_LENGTH, addLegs } from './LegBuilder.js';
import { cachedGeometry, cachedMaterial } from './MeshCache.js';
import { mergeGeometries, partMatrix } from './MeshMerge.js';
import { flat, loftGeometry } from './BlockyHead.js';

const SKULL_Y   = LEG_HIP_Y + 0.73;
const SPINE_Z   = -0.03;

// Cranium rings (top to bottom): crown, brow, cheekbones, upper jaw line.
const SKULL = { hx: 0.112, hz: 0.126, c: 0.05 };
const SKULL_RINGS = [
  [0.118, 0.50, 0],
  [0.090, 0.84, 0],
  [0.030, 1.00, 0],
  [-0.030, 0.96, 0.004],
  [-0.070, 0.78, 0.010]
];

function ribLoop(y, rx, rz, tilt) {
  // Open ring in the XZ plane, gap at the front (+Z) for the breastbone.
  const entries = [];
  const N = 10;
  const GAP = 0.42;
  const pt = (t) => [Math.sin(t) * rx, Math.cos(t) * rz];
  for (let i = 0; i < N; i++) {
    const t0 = GAP + (i / N) * (Math.PI * 2 - GAP * 2);
    const t1 = GAP + ((i + 1) / N) * (Math.PI * 2 - GAP * 2);
    const a = pt(t0);
    const b = pt(t1);
    const dx = b[0] - a[0];
    const dz = b[1] - a[1];
    const len = Math.hypot(dx, dz);
    entries.push({
      geometry: new THREE.BoxGeometry(0.022, 0.02, len * 1.12),
      matrix: partMatrix((a[0] + b[0]) / 2, y + tilt, (a[1] + b[1]) / 2 + SPINE_Z * 0.5,
        0, Math.atan2(dx, dz), 0)
    });
  }
  return entries;
}

function buildBones() {
  const entries = [];

  // --- skull ---------------------------------------------------------------
  const skullY = SKULL_Y;
  entries.push({
    geometry: loftGeometry(SKULL_RINGS, SKULL),
    matrix: partMatrix(0, skullY, 0)
  });
  // Jaw: one block hanging below the cranium, tucked under it (its front stays
  // behind the teeth row, so the chin does not jut out).
  entries.push({
    geometry: new THREE.BoxGeometry(0.1, 0.05, 0.095),
    matrix: partMatrix(0, skullY - 0.106, 0.036)
  });
  // Upper teeth row: little blocks under the nose cavity, flush with the face.
  for (let i = -2; i <= 2; i++) {
    entries.push({
      geometry: new THREE.BoxGeometry(0.014, 0.02, 0.012),
      matrix: partMatrix(i * 0.0165, skullY - 0.082, 0.106)
    });
  }

  // --- neck, spine ---------------------------------------------------------
  for (let i = 0; i < 3; i++) {
    entries.push({
      geometry: flat(new THREE.CylinderGeometry(0.022, 0.024, 0.03, 6)),
      matrix: partMatrix(0, LEG_HIP_Y + 0.585 + i * 0.034, SPINE_Z * (0.6 - i * 0.2))
    });
  }
  const V = 12;
  for (let i = 0; i < V; i++) {
    const y = LEG_HIP_Y + 0.06 + i * 0.044;
    const bulge = Math.sin((i / (V - 1)) * Math.PI) * 0.012;
    const w = 0.027 + 0.004 * Math.sin((i / (V - 1)) * Math.PI);
    entries.push({
      geometry: flat(new THREE.CylinderGeometry(w, w + 0.002, 0.034, 6)),
      matrix: partMatrix(0, y, SPINE_Z - bulge)
    });
    // Spinous process sticking out of the back.
    entries.push({
      geometry: new THREE.BoxGeometry(0.012, 0.016, 0.022),
      matrix: partMatrix(0, y, SPINE_Z - bulge - 0.036)
    });
  }

  // --- ribcage -------------------------------------------------------------
  const RIBS = 7;
  const widths = [0.108, 0.126, 0.138, 0.14, 0.132, 0.118, 0.100];
  for (let i = 0; i < RIBS; i++) {
    const y = LEG_HIP_Y + 0.30 + i * 0.05;
    entries.push(...ribLoop(y, widths[i], 0.082 + 0.006 * Math.sin((i / (RIBS - 1)) * Math.PI), -i * 0.0015));
  }
  // Breastbone.
  entries.push({
    geometry: new THREE.BoxGeometry(0.036, 0.25, 0.024),
    matrix: partMatrix(0, LEG_HIP_Y + 0.46, 0.082)
  });
  entries.push({
    geometry: new THREE.BoxGeometry(0.022, 0.05, 0.02),
    matrix: partMatrix(0, LEG_HIP_Y + 0.31, 0.085)
  });

  // --- shoulders -----------------------------------------------------------
  for (const s of [-1, 1]) {
    entries.push({
      geometry: new THREE.BoxGeometry(0.12, 0.022, 0.03),
      matrix: partMatrix(s * 0.078, LEG_HIP_Y + 0.625, 0.03, 0, 0, s * -0.16)
    });
    entries.push({
      geometry: new THREE.BoxGeometry(0.06, 0.05, 0.06),
      matrix: partMatrix(s * 0.152, LEG_HIP_Y + 0.612, 0.0)
    });
    // Shoulder blade.
    entries.push({
      geometry: new THREE.BoxGeometry(0.07, 0.085, 0.012),
      matrix: partMatrix(s * 0.062, LEG_HIP_Y + 0.55, -0.095, 0.1, s * 0.15, 0)
    });
  }

  // --- pelvis --------------------------------------------------------------
  entries.push({
    geometry: new THREE.BoxGeometry(0.06, 0.09, 0.06),
    matrix: partMatrix(0, LEG_HIP_Y + 0.02, SPINE_Z * 0.8)
  });
  for (const s of [-1, 1]) {
    entries.push({
      geometry: new THREE.BoxGeometry(0.085, 0.085, 0.045),
      matrix: partMatrix(s * 0.085, LEG_HIP_Y + 0.04, -0.01, 0, s * 0.5, s * -0.32)
    });
    entries.push({
      geometry: new THREE.BoxGeometry(0.05, 0.05, 0.07),
      matrix: partMatrix(s * 0.08, LEG_HIP_Y - 0.01, 0.01)
    });
  }
  entries.push({
    geometry: new THREE.BoxGeometry(0.06, 0.035, 0.03),
    matrix: partMatrix(0, LEG_HIP_Y - 0.02, 0.055)
  });

  return mergeGeometries(entries);
}

// Eye sockets, nose cavity and the dark gaps between teeth.
function buildHollows() {
  const entries = [];
  for (const s of [-1, 1]) {
    entries.push({
      geometry: new THREE.BoxGeometry(0.05, 0.05, 0.03),
      matrix: partMatrix(s * 0.05, SKULL_Y + 0.016, 0.117, 0, 0, s * 0.18)
    });
  }
  // Sunk into the face: only their front faces show (proud of it, they read
  // as black slabs from the side).
  entries.push({
    geometry: new THREE.BoxGeometry(0.03, 0.04, 0.02),
    matrix: partMatrix(0, SKULL_Y - 0.036, 0.116, 0, 0, Math.PI / 4)
  });
  entries.push({
    geometry: new THREE.BoxGeometry(0.085, 0.006, 0.014),
    matrix: partMatrix(0, SKULL_Y - 0.094, 0.109)
  });
  return mergeGeometries(entries);
}

// Legs: plain square bones, tapering down, no knee or foot. Centred like the
// shared thigh / shin cylinders (span -L/2 .. +L/2). The 4-sided cylinder is
// turned 45 degrees so its flat faces look front, back and sideways.
function buildFemur() {
  return flat(new THREE.CylinderGeometry(0.023, 0.019, THIGH_LENGTH, 4).rotateY(Math.PI / 4));
}

function buildShin() {
  return flat(new THREE.CylinderGeometry(0.019, 0.015, SHIN_LENGTH, 4).rotateY(Math.PI / 4));
}

// A band round the ribcage, tilted so it runs from one shoulder to the
// opposite flank. Short straight boxes along an ellipse just outside the ribs
// (ribs: x up to ~0.14, z ~0.088 about SPINE_Z * 0.5).
function buildSash() {
  const N = 18;
  const RX = 0.164;
  const RZ = 0.112;
  const CY = LEG_HIP_Y + 0.43;
  const SLOPE = 0.11;       // half the rise across the chest
  const pt = (i) => {
    const a = (i / N) * Math.PI * 2;
    return [Math.sin(a) * RX, CY - Math.sin(a) * SLOPE, Math.cos(a) * RZ + SPINE_Z * 0.5];
  };
  const entries = [];
  for (let i = 0; i < N; i++) {
    const p = pt(i);
    const q = pt(i + 1);
    const dx = q[0] - p[0];
    const dz = q[2] - p[2];
    const len = Math.hypot(dx, dz);
    entries.push({
      geometry: new THREE.BoxGeometry(0.016, 0.075, len * 1.18),
      matrix: partMatrix((p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2,
        0, Math.atan2(dx, dz), 0)
    });
  }
  return mergeGeometries(entries);
}

export function createSkeletonBodyT0(color, teamColor) {
  const group = new THREE.Group();

  const boneColor = new THREE.Color(color).lerp(new THREE.Color(0xe8e0c8), 0.55);
  // Per-instance: SoldierView tints this toward black as HP drops.
  const mat = new THREE.MeshLambertMaterial({ color: boneColor });
  group.add(new THREE.Mesh(cachedGeometry('skeleton.t0.boneGeo', buildBones), mat));

  const hollowMat = cachedMaterial('skeleton.socketMat', () =>
    new THREE.MeshLambertMaterial({ color: 0x1a1408 }));
  const hollows = new THREE.Mesh(cachedGeometry('skeleton.t0.hollowGeo', buildHollows), hollowMat);
  hollows.userData.noShadow = true;
  group.add(hollows);

  addLegs(group, mat,
    cachedGeometry('skeleton.t0.femurGeo.v3', buildFemur),
    cachedGeometry('skeleton.t0.shinGeo.v3', buildShin));

  // Team-coloured sash: a slanted strap that wraps the ribcage (the standard
  // skeleton's solid slab would cut straight through the ribs).
  const sashGeo = cachedGeometry('skeleton.t0.sashGeo', buildSash);
  const sashMat = cachedMaterial(`skeleton.sashMat.${teamColor}`, () =>
    new THREE.MeshLambertMaterial({ color: teamColor }));
  group.add(new THREE.Mesh(sashGeo, sashMat));

  group.userData.baseMaterial = mat;
  return group;
}
