// ===== src/render/mesh/GoblinSkullHelm.js =====
// The deer skull an elite goblin officer wears over his head as a helmet.
// It is a child of the goblin's own head group (GoblinEliteBodyBuilder), so it
// inherits that goblin's size and tilt, and it is cut per head variant: wide or
// deep skulls get a wider or deeper helmet, and the muzzle is lifted just clear
// of that variant's own nose (noses differ 0.78x-1.28x in length), so the nose
// juts out underneath instead of piercing the snout.
// Geometry is in HEAD-LOCAL space (origin = head centre, +Z forward).
import * as THREE from 'three';
import { cachedGeometry, cachedMaterial } from './MeshCache.js';
import { mergeColoredGeometries, paint, partMatrix } from './MeshMerge.js';
import { buildNoseGeometry, noseFrame } from './GoblinNose.js';

const BONE = 0xe6dcc0;
const BONE_SHADE = 0xcdbf9a;
const SOCKET = 0x1c140e;
const ANTLER = 0x8f7248;
const ANTLER_DARK = 0x6e5636;

// Skull size is fitted to the stock head (radius R); the variant's own width and
// depth ride on top. The tier-0 head is a narrow faceted block (BlockyHead.js
// GOBLIN: half-width 0.08, half-depth 0.112), so the skull is squeezed in X and
// barely in Z to keep the same standoff off the crown.
const T0_SQUEEZE = [0.74, 1, 0.95];
const SKULL_R = 0.194;
const NOSE_CLEARANCE = 0.02;

// Highest point of this variant's visible nose beyond the face, head-local.
function noseTopY(p, R, blocky, slim) {
  const geo = buildNoseGeometry(p, R, blocky, p.depthK * (blocky || !slim ? 1 : slim[2]));
  geo.applyMatrix4(noseFrame(p, R));
  const pos = geo.attributes.position;
  let top = -Infinity;
  for (let i = 0; i < pos.count; i++) {
    if (pos.getZ(i) > 0.08) top = Math.max(top, pos.getY(i));
  }
  geo.dispose();
  return top === -Infinity ? 0.03 : top;
}

function buildSkull(p, R, blocky, slim) {
  const entries = [];
  const sq = blocky ? T0_SQUEEZE : (slim || [1, 1, 1]);
  const S = new THREE.Matrix4().makeScale(sq[0] * p.widthK, 1, sq[2] * p.depthK);
  const add = (geo, hex, pose = [0, 0, 0, 0, 0, 0]) => {
    const g = geo.clone();
    g.applyMatrix4(partMatrix(...pose));
    g.applyMatrix4(S);
    entries.push({ geometry: paint(g, hex), matrix: new THREE.Matrix4() });
  };

  const r = SKULL_R;
  // Snout underside sits ~0.41 r under the cranium centre: lift the whole skull
  // until it clears the nose (never lower than the original fit).
  const cy = Math.min(r * 0.95, Math.max(r * 0.5, noseTopY(p, R, blocky, slim) + NOSE_CLEARANCE + r * 0.41));
  const cz = -r * 0.1;

  const cranium = new THREE.SphereGeometry(r * 0.8, 10, 8);
  cranium.scale(1, 0.65, 0.85);
  add(cranium, BONE, [0, cy, cz]);

  // Muzzle: a tapered snout off the brow, narrow nose tip, flattened.
  const snoutLen = r * 1.3;
  const snoutBaseZ = cz + r * 0.55;
  const snoutY = cy - r * 0.2;
  const snout = new THREE.CylinderGeometry(r * 0.16, r * 0.42, snoutLen, 8);
  snout.scale(1, 1, 0.5);
  add(snout, BONE, [0, snoutY, snoutBaseZ + snoutLen / 2, Math.PI / 2, 0, 0]);
  const noseTipZ = snoutBaseZ + snoutLen;

  // Brow ridge, sunken eye sockets, nostril recess.
  add(new THREE.BoxGeometry(r * 0.75, r * 0.14, r * 0.3), BONE_SHADE,
    [0, cy + r * 0.1, snoutBaseZ - r * 0.05]);
  for (const side of [-1, 1]) {
    add(new THREE.SphereGeometry(r * 0.16, 6, 5), SOCKET,
      [side * r * 0.42, cy - r * 0.02, snoutBaseZ - r * 0.08]);
  }
  add(new THREE.BoxGeometry(r * 0.2, r * 0.16, r * 0.1), SOCKET,
    [0, snoutY - r * 0.08, noseTipZ - r * 0.04]);

  for (const side of [-1, 1]) addAntler(add, side, r, cy, cz);
  return mergeColoredGeometries(entries);
}

function addAntlerBone(add, base, dir, len, r0, r1, hex) {
  const mid = base.clone().addScaledVector(dir, len / 2);
  const euler = new THREE.Euler().setFromQuaternion(
    new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir));
  add(new THREE.CylinderGeometry(r1, r0, len, 6), hex,
    [mid.x, mid.y, mid.z, euler.x, euler.y, euler.z]);
  return base.clone().addScaledVector(dir, len);
}

// A forked antler over each temple: tapered main beam leaning up/back/outward,
// two shorter tines branching near the top.
function addAntler(add, side, r, cy, cz) {
  const base = new THREE.Vector3(side * r * 0.5, cy + r * 0.5, cz - r * 0.1);
  const beamDir = new THREE.Vector3(0, 1, 0)
    .applyEuler(new THREE.Euler(-0.5, 0, -side * 0.55)).normalize();
  const beamLen = r * 1.5;
  addAntlerBone(add, base, beamDir, beamLen, r * 0.085, r * 0.04, ANTLER);

  const tineBase = base.clone().addScaledVector(beamDir, beamLen * 0.62);
  const tineUp = new THREE.Vector3(0, 1, 0)
    .applyEuler(new THREE.Euler(-0.08, 0, -side * 0.7)).normalize();
  addAntlerBone(add, tineBase, tineUp, r * 0.75, r * 0.045, r * 0.018, ANTLER_DARK);
  const tineOut = new THREE.Vector3(0, 1, 0)
    .applyEuler(new THREE.Euler(-0.75, 0, -side * 0.3)).normalize();
  addAntlerBone(add, tineBase, tineOut, r * 0.6, r * 0.045, r * 0.018, ANTLER_DARK);
}

// p: GoblinLook variantParams of this head; R: head radius; blocky: tier-0
// block head; slim: GOBLIN_T1_SLIM when the head is the slimmed tier-1 sphere.
export function addGoblinSkullHelm(head, variant, p, R, blocky, slim = null) {
  const geo = cachedGeometry(`goblin.skullHelm.${blocky ? 't0' : slim ? 't1' : 's'}.v${variant}`,
    () => buildSkull(p, R, blocky, slim));
  const mat = cachedMaterial('officer.kitMat', () =>
    new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }));
  head.add(new THREE.Mesh(geo, mat));
}
