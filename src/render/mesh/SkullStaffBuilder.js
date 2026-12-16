// ===== SkullStaffBuilder.js =====
// The Animator's staff (Animated race): a dark wooden shaft topped by a bone
// skull. Built along +Z from the grip, the same convention as ClubBuilder, so
// the composer's weapon anchor holds it in the hand with no extra offsets.
// Experimental; see Animators.js.

import * as THREE from 'three';
import { cachedGeometry, cachedMaterial } from './MeshCache.js';
import { mergeGeometries, partMatrix } from './MeshMerge.js';
import { addSkeletonSkullT0 } from './SkeletonBodyT0.js';
import { SoldierMeshFactory } from '../SoldierMeshFactory.js';

function buildShaft() {
  const g = new THREE.CylinderGeometry(0.03, 0.04, 0.95, 6);
  g.rotateX(Math.PI / 2);
  g.translate(0, 0, 0.45);
  return g;
}

function buildSkull() {
  const g = new THREE.SphereGeometry(0.11, 8, 6);
  g.scale(1, 1.05, 1.1);
  g.translate(0, 0, 1.0);
  return g;
}

function buildEye() {
  return new THREE.SphereGeometry(0.03, 5, 4);
}

// Tier 0 (close-up): the skeleton's own faceted skull (SkeletonBodyT0), one
// merged bone mesh and one merged dark mesh (sockets, nose, teeth gap). The
// skull's face (+Z) is turned to the staff's -Y side, its crown up the shaft.
const T0_SKULL_Z = 1.03;
const T0_SKULL_SCALE = 1.0;
function buildT0Skull() {
  const bone = [];
  const dark = [];
  const turn = new THREE.Matrix4().makeRotationX(Math.PI / 2);
  addSkeletonSkullT0((geometry, color, p) => {
    const matrix = turn.clone().multiply(partMatrix(p[0], p[1], p[2], p[3], p[4], p[5]));
    (color === T0_DARK ? dark : bone).push({ geometry, matrix });
  }, 0, 0, 0, T0_SKULL_SCALE, T0_BONE, T0_DARK);
  // Lift the turned skull to the top of the shaft.
  const lift = new THREE.Matrix4().makeTranslation(0, 0, T0_SKULL_Z);
  const fix = (list) => list.map((e) => ({ geometry: e.geometry, matrix: e.matrix.clone().premultiply(lift) }));
  return { bone: mergeGeometries(fix(bone)), dark: mergeGeometries(fix(dark)) };
}
const T0_BONE = 0xd8d0b8;
const T0_DARK = 0x1a1408;

let t0Parts = null;
function createT0Skull(group) {
  if (!t0Parts) t0Parts = buildT0Skull();
  const parts = t0Parts;
  const bone = new THREE.Mesh(parts.bone,
    cachedMaterial('skullStaff.bone', () => new THREE.MeshLambertMaterial({ color: T0_BONE })));
  const dark = new THREE.Mesh(parts.dark,
    cachedMaterial('skullStaff.socket', () => new THREE.MeshLambertMaterial({ color: T0_DARK })));
  group.add(bone, dark);
}

// The skull's whole mesh is built as a group so the eye sockets can use the
// dark material; the shaft and skull share the cached geometry and material.
export function createSkullStaff() {
  const group = new THREE.Group();
  const wood = new THREE.Mesh(
    cachedGeometry('skullStaff.shaft', buildShaft),
    cachedMaterial('skullStaff.wood', () => new THREE.MeshLambertMaterial({ color: 0x5a4630 }))
  );
  if (SoldierMeshFactory.getTier() === 0) {
    group.add(wood);
    createT0Skull(group);
    group.position.set(0.22, 0.65, 0);
    return group;
  }
  const bone = new THREE.Mesh(
    cachedGeometry('skullStaff.skull', buildSkull),
    cachedMaterial('skullStaff.bone', () => new THREE.MeshLambertMaterial({ color: 0xd8d0b8 }))
  );
  const socket = cachedMaterial('skullStaff.socket', () => new THREE.MeshLambertMaterial({ color: 0x1a1408 }));
  const eyeGeo = cachedGeometry('skullStaff.eye', buildEye);
  const eyeL = new THREE.Mesh(eyeGeo, socket);
  eyeL.position.set(0.045, 0.02, 1.1);
  const eyeR = new THREE.Mesh(eyeGeo, socket);
  eyeR.position.set(-0.045, 0.02, 1.1);
  group.add(wood, bone, eyeL, eyeR);
  // Same grip anchor as the club: the composer overwrites this when it
  // attaches the weapon to a soldier.
  group.position.set(0.22, 0.65, 0);
  return group;
}
