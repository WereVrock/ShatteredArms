// ===== src/render/mesh/SkeletonBodyBuilder.js =====
// Skeleton body: pelvis, spine, rib bars, skull with sockets and jaw, team
// sash, shared legs. Bone shade, skull, jaw, ribs, head tilt and stoop are
// rolled per skeleton (SkeletonLook.js). All upper-body Y values are expressed as offsets from
// LEG_HIP_Y, so a future leg-length change shifts the whole skeleton with it
// rather than leaving the pelvis and skull misaligned with the hip line.
//
// Every bone-material part (pelvis, spine, ribs, skull, jaw) is rigidly
// attached and shares one material, so they merge into a single mesh (see
// MeshMerge.js) — one draw call per skeleton instead of nine, with zero
// visual change. The two eye sockets share a second material and merge
// into a single mesh; the sash keeps its own (cached, shared) material.
//
// The merged geometries are cached (see MeshCache.js); the bone material
// stays per-instance because SoldierView tints it toward black as HP drops.
import * as THREE from 'three';
import { LEG_HIP_Y, addLegs } from './LegBuilder.js';
import { cachedGeometry, cachedMaterial } from './MeshCache.js';
import { mergeGeometries, partMatrix } from './MeshMerge.js';
import { rollSkeletonLook, skeletonKey, SKULL_SCALE, headTilt } from './SkeletonLook.js';

// Five rib widths, one per rib. Indexed so each rib's cached geometry has a
// stable key. Kept module-level so it is obviously a constant rather than a
// per-call literal.
const RIB_WIDTHS = [0.22, 0.27, 0.28, 0.25, 0.20];

// Fixed Y positions, all expressed relative to LEG_HIP_Y. Kept here so the
// cached geometry factory can read them without a captured closure.
const PELVIS_Y      = LEG_HIP_Y;
const SPINE_Y       = LEG_HIP_Y + 0.21;
const RIB_BASE_Y    = LEG_HIP_Y + 0.28;
const RIB_SPACING   = 0.072;
const SKULL_Y       = LEG_HIP_Y + 0.73;
const SOCKET_Y      = LEG_HIP_Y + 0.74;
const SOCKET_Z      = 0.125;
const JAW_Y         = LEG_HIP_Y + 0.63;
const JAW_Z         = 0.08;

// Upper body (above the pelvis) leans forward by `hunch` about the hip line.
const HUNCH = [0, 0.13];

function upperMatrix(look) {
  const m = new THREE.Matrix4().makeTranslation(0, PELVIS_Y, 0);
  m.multiply(new THREE.Matrix4().makeRotationX(HUNCH[look.hunch]));
  m.multiply(new THREE.Matrix4().makeTranslation(0, -PELVIS_Y, 0));
  return m;
}

// Skull-space part (x, y, z relative to the skull centre) -> body space:
// shape scale, then the head tilt about the neck, then the hunch.
const NECK_Y = SKULL_Y - 0.12;
function headMatrix(look, x, y, z, rx = 0) {
  const [tx, tz] = headTilt(look);
  const [sx, sy, sz] = SKULL_SCALE[look.skull];
  const m = upperMatrix(look);
  m.multiply(new THREE.Matrix4().makeTranslation(0, NECK_Y, 0));
  m.multiply(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(tx, 0, tz)));
  m.multiply(new THREE.Matrix4().makeTranslation(0, SKULL_Y - NECK_Y, 0));
  m.multiply(new THREE.Matrix4().makeScale(sx, sy, sz));
  m.multiply(partMatrix(x, y, z, rx));
  return m;
}

function buildBones(look) {
  const up = upperMatrix(look);
  const upper = (x, y, z, rx = 0, ry = 0, rz = 0) =>
    up.clone().multiply(partMatrix(x, y, z, rx, ry, rz));
  const entries = [
    { geometry: new THREE.BoxGeometry(0.22, 0.1, 0.14), matrix: partMatrix(0, PELVIS_Y, 0) },
    { geometry: new THREE.CylinderGeometry(0.03, 0.03, 0.36, 5), matrix: upper(0, SPINE_Y, 0) }
  ];
  for (let i = 0; i < RIB_WIDTHS.length; i++) {
    const y = RIB_BASE_Y + i * RIB_SPACING;
    const w = RIB_WIDTHS[i];
    if (look.rib - 2 === i) {
      // Snapped: half the rib is gone on one side, the stub sags.
      const s = look.ribSide;
      entries.push({
        geometry: new THREE.BoxGeometry(w * 0.58, 0.028, 0.16),
        matrix: upper(-s * w * 0.21, y, 0, 0, 0, s * -0.14)
      });
    } else {
      entries.push({ geometry: new THREE.BoxGeometry(w, 0.028, 0.16), matrix: upper(0, y, 0) });
    }
  }
  const torsoCount = entries.length;   // the rest is skull and jaw
  entries.push({ geometry: new THREE.SphereGeometry(0.15, 8, 7), matrix: headMatrix(look, 0, 0, 0) });
  if (look.jaw === 0) {
    entries.push({
      geometry: new THREE.BoxGeometry(0.11, 0.05, 0.10),
      matrix: headMatrix(look, 0, JAW_Y - SKULL_Y, JAW_Z)
    });
  } else if (look.jaw === 1) {
    entries.push({
      geometry: new THREE.BoxGeometry(0.11, 0.05, 0.10),
      matrix: headMatrix(look, 0, JAW_Y - SKULL_Y - 0.035, JAW_Z + 0.01, 0.4)
    });
  }
  return { stays: entries.slice(0, torsoCount), head: entries.slice(torsoCount) };
}

function buildSockets(look) {
  return mergeGeometries([-0.05, 0.05].map((x) => ({
    geometry: new THREE.SphereGeometry(0.028, 6, 5),
    matrix: headMatrix(look, x, SOCKET_Y - SKULL_Y, SOCKET_Z)
  })));
}

// seed: soldier id (see SkeletonLook.js). Omit for a random look.
export function createSkeletonBody(color, teamColor, seed) {
  const group = new THREE.Group();
  const look = rollSkeletonLook(seed);
  const key = skeletonKey(look);

  const boneColor = new THREE.Color(color).lerp(new THREE.Color(look.bone), 0.55);
  // Per-instance: SoldierView tints this toward black as HP drops.
  const mat = new THREE.MeshLambertMaterial({ color: boneColor });

  // All bone-material parts merged into one mesh: one draw call.
  const bones = new THREE.Mesh(cachedGeometry(`skeleton.boneGeo.${key}`, () => {
    const { stays, head } = buildBones(look);
    return mergeGeometries([...stays, ...head]);
  }), mat);
  bones.userData.goreSplit = () => ({
    stays: cachedGeometry(`skeleton.boneGeo.${key}.torso`, () => mergeGeometries(buildBones(look).stays)),
    head: cachedGeometry(`skeleton.boneGeo.${key}.head`, () => mergeGeometries(buildBones(look).head))
  });
  group.add(bones);
  const neckZ = Math.sin(HUNCH[look.hunch]) * (NECK_Y - PELVIS_Y);
  group.userData.goreNeck = { y: NECK_Y - 0.03, z: neckZ, headY: NECK_Y, headZ: neckZ, r: 0.03, tilt: 0 };

  const socketMat = cachedMaterial('skeleton.socketMat', () =>
    new THREE.MeshLambertMaterial({ color: 0x1a1408 }));
  const sockets = new THREE.Mesh(
    cachedGeometry(`skeleton.socketsGeo.${key}`, () => buildSockets(look)), socketMat);
  sockets.userData.goreHead = true;
  group.add(sockets);

  addLegs(group, mat);

  // Team-coloured sash: a thin box draped diagonally across the ribcage.
  const sashGeo = cachedGeometry('skeleton.sashGeo', () =>
    new THREE.BoxGeometry(0.08, 0.42, 0.19));
  const sashMat = cachedMaterial(`skeleton.sashMat.${teamColor}`, () =>
    new THREE.MeshLambertMaterial({ color: teamColor }));
  const sash = new THREE.Mesh(sashGeo, sashMat);
  sash.position.y = LEG_HIP_Y + 0.42;
  sash.rotation.z = Math.PI / 5;
  if (look.hunch) {
    const lean = new THREE.Group();
    lean.position.y = PELVIS_Y;
    lean.rotation.x = HUNCH[look.hunch];
    sash.position.y -= PELVIS_Y;
    lean.add(sash);
    group.add(lean);
  } else {
    group.add(sash);
  }

  group.userData.baseMaterial = mat;
  return group;
}
