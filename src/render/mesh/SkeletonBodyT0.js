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
// The per-skeleton look (SkeletonLook.js) bends the same parts: skull shape,
// jaw, a snapped rib, head tilt, stoop, missing teeth and a cranium crack.
import * as THREE from 'three';
import { LEG_HIP_Y, THIGH_LENGTH, SHIN_LENGTH, addLegs } from './LegBuilder.js';
import { cachedGeometry, cachedMaterial } from './MeshCache.js';
import { mergeGeometries, partMatrix } from './MeshMerge.js';
import { flat, loftGeometry } from './BlockyHead.js';
import { rollSkeletonLook, skeletonKey, SKULL_SCALE, headTilt } from './SkeletonLook.js';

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

// The same neutral skull in local space, reused by goblin trophy poles.
export function addSkeletonSkullT0(add, x, y, z, scale, bone, dark) {
  const part = (geo, color, px, py, pz, rz = 0) => {
    geo.scale(scale, scale, scale);
    add(geo, color, [x + px * scale, y + py * scale, z + pz * scale, 0, 0, rz]);
  };
  part(loftGeometry(SKULL_RINGS, SKULL), bone, 0, 0, 0);
  part(new THREE.BoxGeometry(0.1, 0.05, 0.095), bone, 0, -0.106, 0.036);
  for (let i = -2; i <= 2; i++) part(new THREE.BoxGeometry(0.014, 0.02, 0.012), bone, i * 0.0165, -0.082, 0.106);
  for (const side of [-1, 1]) part(new THREE.BoxGeometry(0.05, 0.05, 0.03), dark, side * 0.05, 0.016, 0.117, side * 0.18);
  part(new THREE.BoxGeometry(0.03, 0.04, 0.02), dark, 0, -0.036, 0.116, Math.PI / 4);
  part(new THREE.BoxGeometry(0.085, 0.006, 0.014), dark, 0, -0.094, 0.109);
}

function ribLoop(y, rx, rz, tilt, skip = null) {
  // Open ring in the XZ plane, gap at the front (+Z) for the breastbone.
  const entries = [];
  const N = 10;
  const GAP = 0.42;
  const pt = (t) => [Math.sin(t) * rx, Math.cos(t) * rz];
  for (let i = 0; i < N; i++) {
    if (skip && skip.includes(i)) continue;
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

const PELVIS_Y = LEG_HIP_Y;
const NECK_Y = SKULL_Y - 0.12;
const HUNCH = [0, 0.13];

function upperMatrix(look) {
  const m = new THREE.Matrix4().makeTranslation(0, PELVIS_Y, 0);
  m.multiply(new THREE.Matrix4().makeRotationX(HUNCH[look.hunch]));
  m.multiply(new THREE.Matrix4().makeTranslation(0, -PELVIS_Y, 0));
  return m;
}

// Skull-space part -> body space: shape scale, head tilt about the neck, stoop.
function headMatrix(look, x, y, z, rx = 0, ry = 0, rz = 0) {
  const [tx, tz] = headTilt(look);
  const [sx, sy, sz] = SKULL_SCALE[look.skull];
  const m = upperMatrix(look);
  m.multiply(new THREE.Matrix4().makeTranslation(0, NECK_Y, 0));
  m.multiply(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(tx, 0, tz)));
  m.multiply(new THREE.Matrix4().makeTranslation(0, SKULL_Y - NECK_Y, 0));
  m.multiply(new THREE.Matrix4().makeScale(sx, sy, sz));
  m.multiply(partMatrix(x, y, z, rx, ry, rz));
  return m;
}

// Rib segments left out for a snapped rib (front half of one side).
const RIB_BREAK = { 1: [1, 2, 3], [-1]: [6, 7, 8] };

function buildBones(look) {
  const entries = [];
  const up = upperMatrix(look);
  const upperEntry = (e) => { e.matrix = up.clone().multiply(e.matrix); return e; };

  // --- skull ---------------------------------------------------------------
  entries.push({ geometry: loftGeometry(SKULL_RINGS, SKULL), matrix: headMatrix(look, 0, 0, 0) });
  // Jaw: one block hanging below the cranium, tucked under it (its front stays
  // behind the teeth row, so the chin does not jut out). Open: dropped and
  // swung down. Lost: none.
  if (look.jaw === 0) {
    entries.push({ geometry: new THREE.BoxGeometry(0.1, 0.05, 0.095), matrix: headMatrix(look, 0, -0.106, 0.036) });
  } else if (look.jaw === 1) {
    entries.push({ geometry: new THREE.BoxGeometry(0.1, 0.05, 0.095), matrix: headMatrix(look, 0, -0.138, 0.046, 0.42) });
  }
  // Upper teeth row: little blocks under the nose cavity, flush with the face.
  for (let i = -2; i <= 2; i++) {
    if (look.teeth & (1 << (i + 2))) continue;
    entries.push({ geometry: new THREE.BoxGeometry(0.014, 0.02, 0.012), matrix: headMatrix(look, i * 0.0165, -0.082, 0.106) });
  }

  const headCount = entries.length;   // everything so far is the head
  const body = [];
  // --- neck, spine ---------------------------------------------------------
  for (let i = 0; i < 3; i++) {
    body.push({
      geometry: flat(new THREE.CylinderGeometry(0.022, 0.024, 0.03, 6)),
      matrix: partMatrix(0, LEG_HIP_Y + 0.585 + i * 0.034, SPINE_Z * (0.6 - i * 0.2))
    });
  }
  const V = 12;
  for (let i = 0; i < V; i++) {
    const y = LEG_HIP_Y + 0.06 + i * 0.044;
    const bulge = Math.sin((i / (V - 1)) * Math.PI) * 0.012;
    const w = 0.027 + 0.004 * Math.sin((i / (V - 1)) * Math.PI);
    body.push({
      geometry: flat(new THREE.CylinderGeometry(w, w + 0.002, 0.034, 6)),
      matrix: partMatrix(0, y, SPINE_Z - bulge)
    });
    // Spinous process sticking out of the back.
    body.push({
      geometry: new THREE.BoxGeometry(0.012, 0.016, 0.022),
      matrix: partMatrix(0, y, SPINE_Z - bulge - 0.036)
    });
  }

  // --- ribcage -------------------------------------------------------------
  const RIBS = 7;
  const widths = [0.108, 0.126, 0.138, 0.14, 0.132, 0.118, 0.100];
  for (let i = 0; i < RIBS; i++) {
    const y = LEG_HIP_Y + 0.30 + i * 0.05;
    const skip = look.rib - 1 === i ? RIB_BREAK[look.ribSide] : null;
    body.push(...ribLoop(y, widths[i], 0.082 + 0.006 * Math.sin((i / (RIBS - 1)) * Math.PI), -i * 0.0015, skip));
  }
  // Breastbone.
  body.push({
    geometry: new THREE.BoxGeometry(0.036, 0.25, 0.024),
    matrix: partMatrix(0, LEG_HIP_Y + 0.46, 0.082)
  });
  body.push({
    geometry: new THREE.BoxGeometry(0.022, 0.05, 0.02),
    matrix: partMatrix(0, LEG_HIP_Y + 0.31, 0.085)
  });

  // --- shoulders -----------------------------------------------------------
  for (const s of [-1, 1]) {
    body.push({
      geometry: new THREE.BoxGeometry(0.12, 0.022, 0.03),
      matrix: partMatrix(s * 0.078, LEG_HIP_Y + 0.625, 0.03, 0, 0, s * -0.16)
    });
    body.push({
      geometry: new THREE.BoxGeometry(0.06, 0.05, 0.06),
      matrix: partMatrix(s * 0.152, LEG_HIP_Y + 0.612, 0.0)
    });
    // Shoulder blade.
    body.push({
      geometry: new THREE.BoxGeometry(0.07, 0.085, 0.012),
      matrix: partMatrix(s * 0.062, LEG_HIP_Y + 0.55, -0.095, 0.1, s * 0.15, 0)
    });
  }
  entries.push(...body.map(upperEntry));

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

  return { stays: entries.slice(headCount), head: entries.slice(0, headCount) };
}

// Eye sockets, nose cavity, the dark gaps between teeth (and where teeth are
// missing) and the cranium crack.
function buildHollows(look) {
  const entries = [];
  for (const s of [-1, 1]) {
    entries.push({
      geometry: new THREE.BoxGeometry(0.05, 0.05, 0.03),
      matrix: headMatrix(look, s * 0.05, 0.016, 0.117, 0, 0, s * 0.18)
    });
  }
  // Sunk into the face: only their front faces show (proud of it, they read
  // as black slabs from the side).
  entries.push({
    geometry: new THREE.BoxGeometry(0.03, 0.04, 0.02),
    matrix: headMatrix(look, 0, -0.036, 0.116, 0, 0, Math.PI / 4)
  });
  entries.push({
    geometry: new THREE.BoxGeometry(0.085, 0.006, 0.014),
    matrix: headMatrix(look, 0, -0.094, 0.109)
  });
  for (let i = -2; i <= 2; i++) {
    if (!(look.teeth & (1 << (i + 2)))) continue;
    entries.push({
      geometry: new THREE.BoxGeometry(0.013, 0.019, 0.006),
      matrix: headMatrix(look, i * 0.0165, -0.082, 0.104)
    });
  }
  if (look.crack) {
    // A zigzag across the flat crown, back to front.
    const s = look.ribSide;
    const pts = [[-0.03 * s, -0.048], [0.004 * s, -0.014], [-0.008 * s, 0.012], [0.026 * s, 0.04]];
    for (let i = 0; i < pts.length - 1; i++) {
      const [x0, z0] = pts[i];
      const [x1, z1] = pts[i + 1];
      const len = Math.hypot(x1 - x0, z1 - z0);
      entries.push({
        geometry: new THREE.BoxGeometry(0.006, 0.004, len + 0.004),
        matrix: headMatrix(look, (x0 + x1) / 2, 0.1192, (z0 + z1) / 2, 0, Math.atan2(x1 - x0, z1 - z0), 0)
      });
    }
  }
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
  // Smooth ring (32 sides, smooth normals), not boxes: boxes read as faceted blocks.
  const RX = 0.164;
  const RZ = 0.112;
  const CY = LEG_HIP_Y + 0.43;
  const SLOPE = 0.11;       // half the rise across the chest
  const WIDTH = 0.075;
  const ring = new THREE.CylinderGeometry(1, 1, WIDTH, 32, 1, true);
  const pos = ring.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i) * RX;
    const z = pos.getZ(i) * RZ + SPINE_Z * 0.5;
    pos.setXYZ(i, x, CY - (x / RX) * SLOPE + pos.getY(i), z);
  }
  ring.computeVertexNormals();
  return ring;
}

// seed: soldier id (see SkeletonLook.js). Omit for a random look.
export function createSkeletonBodyT0(color, teamColor, seed) {
  const group = new THREE.Group();
  const look = rollSkeletonLook(seed);
  const key = skeletonKey(look);

  const boneColor = new THREE.Color(color).lerp(new THREE.Color(look.bone), 0.55);
  // Per-instance: SoldierView tints this toward black as HP drops.
  const mat = new THREE.MeshLambertMaterial({ color: boneColor });
  const boneKey = `skeleton.t0.boneGeo.${key}.${look.teeth}`;
  const bones = new THREE.Mesh(cachedGeometry(boneKey, () => {
    const { stays, head } = buildBones(look);
    return mergeGeometries([...head, ...stays]);
  }), mat);
  bones.userData.goreSplit = () => ({
    stays: cachedGeometry(`${boneKey}.torso`, () => mergeGeometries(buildBones(look).stays)),
    head: cachedGeometry(`${boneKey}.head`, () => mergeGeometries(buildBones(look).head))
  });
  group.add(bones);
  const neckZ = Math.sin(HUNCH[look.hunch]) * (NECK_Y - PELVIS_Y);
  group.userData.goreNeck = { y: NECK_Y - 0.02, z: neckZ, headY: NECK_Y, headZ: neckZ, r: 0.03, tilt: 0 };

  const hollowMat = cachedMaterial('skeleton.socketMat', () =>
    new THREE.MeshLambertMaterial({ color: 0x1a1408 }));
  const hollows = new THREE.Mesh(cachedGeometry(`skeleton.t0.hollowGeo.${key}.${look.teeth}.${look.crack}`, () => buildHollows(look)), hollowMat);
  hollows.userData.noShadow = true;
  hollows.userData.goreHead = true;
  group.add(hollows);

  addLegs(group, mat,
    cachedGeometry('skeleton.t0.femurGeo.v3', buildFemur),
    cachedGeometry('skeleton.t0.shinGeo.v3', buildShin));

  // Team-coloured sash: a slanted strap that wraps the ribcage (the standard
  // skeleton's solid slab would cut straight through the ribs).
  const sashGeo = cachedGeometry('skeleton.t0.sashGeo.v2', buildSash);
  const sashMat = cachedMaterial(`skeleton.sashMat.v2.${teamColor}`, () =>
    new THREE.MeshLambertMaterial({ color: teamColor, side: THREE.DoubleSide }));
  const sash = new THREE.Mesh(sashGeo, sashMat);
  if (look.hunch) {
    const lean = new THREE.Group();
    lean.position.y = PELVIS_Y;
    lean.rotation.x = HUNCH[look.hunch];
    sash.position.y = -PELVIS_Y;
    lean.add(sash);
    group.add(lean);
  } else {
    group.add(sash);
  }

  group.userData.baseMaterial = mat;
  return group;
}
