// ===== src/render/mesh/GoblinEliteGear.js =====
// Elite body gear, in the upper torso's slouch-pivot space (origin at the
// waist, +Y up the torso axis, +Z forward). Fitted to the t-shirt profile.
//
//   buckle     always, on the front of the TEAM-colour rag belt (the rag belt
//              is the belt; a second black belt would hide the team colour)
//   shoulders  none | pads | spiked. ONE pauldron, on the SHIELD side (-X).
//              The weapon side stays free: the sword blade stands at x = 0.14
//              and swings in that plane, so a pauldron there always clipped.
//   chest      none | bandolier (front arc only) | plate
//   collar     spiked neck ring
//
// PERFORMANCE: every part is its own cached geometry (dark or trim), so the
// number of distinct geometries is the SUM of the options (10), not their
// product (it used to be up to 48). Each distinct geometry is one instanced
// draw call. All gear meshes are noShadow: they are far below the shadow-map
// texel size, so a shadow draw for them is wasted.
import * as THREE from 'three';
import { cachedGeometry } from './MeshCache.js';
import { mergeGeometries, partMatrix } from './MeshMerge.js';
import { profileRadiusAt } from './GoblinLook.js';
import { spikeEntry } from './GoblinEliteParts.js';

// Waist radius used for the elite rag belt and loincloth. Slightly larger than
// the common goblin's 0.093 so the forward-leaning shirt stays inside the belt
// (GoblinRags belt radius = waistRadius * 1.30).
export const ELITE_WAIST_RADIUS = 0.100;
const RAG_BELT_RADIUS = ELITE_WAIST_RADIUS * 1.30;

// Shield sits on -X (SoldierView: lateral = -SHIELD_LATERAL), weapon on +X.
const SHIELD_SIDE = -1;

// T-shirt: torso cover from just below the waist to the base of the neck.
// Lower part is slim (about 0.008 proud of the torso) so it stays inside the
// rag belt even leaning forward; upper part stays generous to cover the hump.
export const GOBLIN_TSHIRT_PROFILE = [
  new THREE.Vector2(0.000, -0.03),
  new THREE.Vector2(0.102, -0.03),
  new THREE.Vector2(0.106, -0.02),
  new THREE.Vector2(0.106,  0.02),
  new THREE.Vector2(0.103,  0.06),
  new THREE.Vector2(0.097,  0.10),
  new THREE.Vector2(0.090,  0.15),
  new THREE.Vector2(0.086,  0.19),
  new THREE.Vector2(0.080,  0.22),
  new THREE.Vector2(0.000,  0.22)
];

const shirtR = (y) => profileRadiusAt(GOBLIN_TSHIRT_PROFILE, y);

function parts() {
  return { dark: [], trim: [] };
}

// Buckle on the front of the rag belt. The pivot is slouched forward, so the
// buckle is counter-rotated to sit level in world space.
function beltParts(slouchRad) {
  const p = parts();
  const frame = new THREE.Matrix4().makeRotationX(-slouchRad);
  p.trim.push({
    geometry: new THREE.BoxGeometry(0.040, 0.034, 0.014),
    matrix: frame.clone().multiply(partMatrix(0, 0, RAG_BELT_RADIUS + 0.001))
  });
  return p;
}

// One pauldron on the shield side.
function shoulderParts(kind) {
  const p = parts();
  const side = SHIELD_SIDE;
  const pad = new THREE.SphereGeometry(0.052, 8, 6);
  pad.scale(1, 0.7, 1.15);
  p.dark.push({
    geometry: pad,
    matrix: partMatrix(side * 0.098, 0.20, -0.008, 0, 0, -side * 0.30)
  });
  if (kind === 'pads') {
    p.trim.push({
      geometry: new THREE.SphereGeometry(0.011, 5, 4),
      matrix: partMatrix(side * 0.116, 0.229, -0.008)
    });
  } else {
    for (const zs of [-1, 1]) {
      p.trim.push(spikeEntry(
        new THREE.Vector3(side * 0.106, 0.208, zs * 0.022),
        new THREE.Vector3(side * 0.5, 0.85, zs * 0.3),
        0.07, 0.013, 5));
    }
  }
  return p;
}

// A strap over the FRONT of the chest only (it ends before the sides, where
// the sword hangs). It follows the shirt surface diagonally.
const BANDOLIER_HALF_ARC = 1.25;

function strapGeometry(y0, slope, side) {
  const steps = 14;
  const pts = [];
  for (let i = 0; i <= steps; i++) {
    const phi = -BANDOLIER_HALF_ARC + (i / steps) * 2 * BANDOLIER_HALF_ARC;
    const y = y0 + side * slope * Math.sin(phi);
    const r = shirtR(y) + 0.011;
    pts.push(new THREE.Vector3(r * Math.sin(phi), y, r * Math.cos(phi)));
  }
  return {
    tube: new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, false), 24, 0.0095, 5, false),
    pts
  };
}

function bandolierParts(side) {
  const p = parts();
  const y0 = 0.115;
  const { tube, pts } = strapGeometry(y0, 0.07, side);
  p.trim.push({ geometry: tube });
  // Round the open ends off.
  for (const end of [pts[0], pts[pts.length - 1]]) {
    p.trim.push({
      geometry: new THREE.SphereGeometry(0.0095, 5, 4),
      matrix: partMatrix(end.x, end.y, end.z)
    });
  }
  const buckle = new THREE.CylinderGeometry(0.02, 0.02, 0.012, 8);
  buckle.rotateX(Math.PI / 2); // axis along +Z
  p.trim.push({
    geometry: buckle,
    matrix: partMatrix(0, y0, shirtR(y0) + 0.014)
  });
  return p;
}

// Front breastplate: a partial lathe shell centred on the front (phi 0 = +Z).
function plateParts() {
  const p = parts();
  const ys = [0.035, 0.08, 0.125, 0.17, 0.2];
  const pts = ys.map((y) => new THREE.Vector2(shirtR(y) + 0.013, y));
  p.trim.push({ geometry: new THREE.LatheGeometry(pts, 7, -0.85, 1.7) });
  return p;
}

function collarParts() {
  const p = parts();
  const y = 0.205;
  const r = shirtR(y) + 0.006;
  p.dark.push({
    geometry: new THREE.TorusGeometry(r, 0.011, 5, 14),
    matrix: partMatrix(0, y, 0, Math.PI / 2, 0, 0)
  });
  for (let k = 0; k < 8; k++) {
    const phi = k * (Math.PI / 4) + Math.PI / 8;
    const nx = Math.sin(phi);
    const nz = Math.cos(phi);
    p.trim.push(spikeEntry(
      new THREE.Vector3(nx * r, y, nz * r),
      new THREE.Vector3(nx * 0.82, 0.57, nz * 0.82),
      0.048, 0.011, 4));
  }
  return p;
}

// One cached mesh of one gear part. `which` is 'dark' or 'trim'; `build` runs
// only on a cache miss and must have entries for `which`.
function gearMesh(key, which, build, material) {
  const geo = cachedGeometry(`goblinElite.gear.v3.${key}.${which}`, () =>
    mergeGeometries(build()[which]));
  const mesh = new THREE.Mesh(geo, material);
  mesh.userData.noShadow = true;
  return mesh;
}

// Adds the gear to the slouch pivot. slouchRad MUST be the same value the
// body builder rotates the pivot by.
export function addEliteGear(pivot, elite, darkMat, trimMat, slouchRad) {
  pivot.add(gearMesh('buckle', 'trim', () => beltParts(slouchRad), trimMat));

  if (elite.shoulders !== 'none') {
    const key = `shoulder.${elite.shoulders}`;
    const build = () => shoulderParts(elite.shoulders);
    pivot.add(gearMesh(key, 'dark', build, darkMat));
    pivot.add(gearMesh(key, 'trim', build, trimMat));
  }

  if (elite.chest === 'bandolier') {
    const key = `bandolier.${elite.chestSide > 0 ? 'R' : 'L'}`;
    pivot.add(gearMesh(key, 'trim', () => bandolierParts(elite.chestSide), trimMat));
  } else if (elite.chest === 'plate') {
    pivot.add(gearMesh('plate', 'trim', plateParts, trimMat));
  }

  if (elite.collar) {
    pivot.add(gearMesh('collar', 'dark', collarParts, darkMat));
    pivot.add(gearMesh('collar', 'trim', collarParts, trimMat));
  }
}