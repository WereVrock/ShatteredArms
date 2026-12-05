// ===== src/render/mesh/BeastLodModels.js =====
// LOD tiers 2-4 for the hobgoblin beast mount (BeastMountBuilder) and the
// goblin war hound (HoundBuilder). Same palettes (BEAST_SKINS, HOUND_COATS,
// HOUND_EYES) and the same seed -> look roll as the detailed builders, so an
// individual keeps its colours when its tier changes. Individual marks (snapped
// horns, scars, torn ear) exist only in the detailed tier.
//
// Same leg-pivot contract (group.userData.horseLegs) and the same rider seat /
// mounted-leg pose values as the detailed builders.
//
//   Medium: half the segments, small details dropped, legs 2-3 piece.
//   Simple: boxes and cones, single-piece legs.
//   Ultra : one coloured box, no legs (like the ultra horse).
import * as THREE from 'three';
import { cachedGeometry, cachedMaterial } from './MeshCache.js';
import { mergeGeometries, mergeColoredGeometries, partMatrix } from './MeshMerge.js';
import { colored, scaledMatrix, shadedPart, addTaper } from './MountParts.js';
import { topSurfaceYAtZ, BEAST_SKINS, rollBeastLook } from './BeastMountBuilder.js';
import { HOUND_COATS, HOUND_EYES, rollHoundLook } from './HoundBuilder.js';

const MOUNT_SCALE = 1.4;
const HAS_CAPSULE = !!THREE.CapsuleGeometry;
const CAP_KEY = HAS_CAPSULE ? 'cap' : 'cyl';

// Capsule of radius r and cylindrical section `len`, long axis Y.
function capsule(r, len, capSeg, radSeg) {
  return HAS_CAPSULE
    ? new THREE.CapsuleGeometry(r, len, capSeg, radSeg)
    : new THREE.CylinderGeometry(r, r, len + r * 2, radSeg);
}

// Four leg pivots keyed end-first ('fl','fr','bl','br'), same as every mount.
function addLegPivots(group, mat, legGeo, xs, zs, topY) {
  const legs = {};
  for (const lx of xs) {
    for (const lz of zs) {
      const pivot = new THREE.Group();
      pivot.position.set(lx, topY, lz);
      pivot.add(new THREE.Mesh(legGeo, mat));
      group.add(pivot);
      legs[(lz > 0 ? 'f' : 'b') + (lx < 0 ? 'l' : 'r')] = pivot;
    }
  }
  group.userData.horseLegs = legs;
}

// ===========================================================================
// BEAST MOUNT
// ===========================================================================

const B_MOUTH = 0x140806;
const B_BONE = 0xd8d0b0;

const B_BODY_Y = 0.24, B_BODY_Z = 0.06, B_BODY_LEN = 0.50, B_BODY_W = 0.36;
const B_HAUNCH_Y = 0.22, B_HAUNCH_Z = -0.22, B_HAUNCH_W = 0.30, B_HAUNCH_D = 0.34;

function beastFinish(group, mat, legGeo) {
  addLegPivots(group, mat, legGeo, [-0.12, 0.12], [-0.20, 0.16], 0.24);
  group.scale.setScalar(MOUNT_SCALE);
  group.userData.riderMountHeight = 0.25;
  // Mounted-leg pose overrides, identical to BeastMountBuilder.
  group.userData.riderThighOutRad = 1.20;
  group.userData.riderThighOutX = 0.06;
  group.userData.riderThighForwardZ = 0.06;
  group.userData.riderThighForwardRad = 0.40;
  group.userData.riderShinBackRad = 0.55;
}

function beastMat() {
  return cachedMaterial('beast.vcMat', () =>
    new THREE.MeshLambertMaterial({ vertexColors: true }));
}

// ---- Medium ---------------------------------------------------------------

export function createMediumBeastMount(seed) {
  const group = new THREE.Group();
  const mat = beastMat();
  const skin = rollBeastLook(seed).skin;
  const S = BEAST_SKINS[skin];

  const bodyGeo = cachedGeometry(`beast.medium.v3.body.${CAP_KEY}.${skin}`, () => {
    const e = [];
    const shade = (g, m) => e.push(shadedPart(g, m, S.top, S.side, S.belly));
    const part = (g, hex, m) => e.push(colored(g, hex, m));
    const sphere = () => new THREE.SphereGeometry(1, 7, 5);

    shade(capsule(B_BODY_W / 2, B_BODY_LEN - B_BODY_W, 2, 7),
      partMatrix(0, B_BODY_Y, B_BODY_Z, Math.PI / 2, 0, 0));
    shade(capsule(B_HAUNCH_W / 2, B_HAUNCH_D - B_HAUNCH_W, 2, 7),
      partMatrix(0, B_HAUNCH_Y, B_HAUNCH_Z, Math.PI / 2, 0, 0));
    shade(sphere(), scaledMatrix(0, 0.20, 0.28, 0.15, 0.14, 0.13));

    // Head.
    shade(sphere(), scaledMatrix(0, 0.35, 0.34, 0.13, 0.10, 0.095));
    shade(new THREE.CylinderGeometry(0.058, 0.088, 0.17, 6),
      scaledMatrix(0, 0.285, 0.47, 1, 1, 0.8, Math.PI / 2 + 0.08, 0, 0));
    part(new THREE.CylinderGeometry(0.04, 0.065, 0.17, 6), S.jaw,
      scaledMatrix(0, 0.175, 0.47, 1, 1, 0.6, Math.PI / 2 + 0.02, 0, 0));
    part(new THREE.BoxGeometry(0.14, 0.02, 0.17), B_MOUTH,
      partMatrix(0, 0.214, 0.47));

    for (const side of [-1, 1]) {
      part(new THREE.BoxGeometry(0.095, 0.04, 0.09), S.dark,
        partMatrix(side * 0.065, 0.405, 0.385, 0.1, 0, side * 0.35));
      part(new THREE.BoxGeometry(0.045, 0.022, 0.03), S.eye,
        partMatrix(side * 0.07, 0.355, 0.405, 0, 0, side * 0.35));
      // One-segment horn (short, clear of the rider's shield) and tusk.
      addTaper(e, [side * 0.07, 0.395, 0.325], 0.13, 0.04, 0.004, 5,
        -0.4, -side * 0.3, B_BONE);
      addTaper(e, [side * 0.07, 0.185, 0.50], 0.18, 0.034, 0.004, 5,
        0.3, -side * 0.65, B_BONE);
    }

    // Tail: club in two segments.
    const mid = addTaper(e, [0, 0.23, -0.37], 0.12, 0.065, 0.045, 5, -2.05, 0, S.side);
    addTaper(e, mid, 0.10, 0.045, 0.008, 5, -2.5, 0, S.side);

    // Spinal plates on the real topline.
    const N = 5;
    for (let i = 0; i < N; i++) {
      const t = i / (N - 1);
      const z = 0.20 + (-0.26 - 0.20) * t;
      const h = 0.05 + 0.055 * Math.sin((t * 0.8 + 0.1) * Math.PI);
      part(new THREE.ConeGeometry(0.03, h, 3), B_BONE,
        partMatrix(0, topSurfaceYAtZ(z) - 0.015 + h / 2, z, -0.15, 0, 0));
    }
    return mergeColoredGeometries(e);
  });
  group.add(new THREE.Mesh(bodyGeo, mat));

  const legGeo = cachedGeometry(`beast.medium.v3.leg.${skin}`, () =>
    mergeColoredGeometries([
      colored(new THREE.CylinderGeometry(0.07, 0.055, 0.13, 5), S.side, partMatrix(0, -0.055, 0)),
      colored(new THREE.CylinderGeometry(0.046, 0.04, 0.11, 5), S.dark, partMatrix(0, -0.15, 0)),
      colored(new THREE.CylinderGeometry(0.05, 0.062, 0.04, 5), S.foot,
        scaledMatrix(0, -0.22, 0.01, 1, 1, 1.3))
    ]));
  beastFinish(group, mat, legGeo);
  return group;
}

// ---- Simple ---------------------------------------------------------------

export function createSimpleBeastMount(seed) {
  const group = new THREE.Group();
  const mat = beastMat();
  const skin = rollBeastLook(seed).skin;
  const S = BEAST_SKINS[skin];

  const bodyGeo = cachedGeometry(`beast.simple.v3.body.${skin}`, () => {
    const e = [];
    const shade = (g, m) => e.push(shadedPart(g, m, S.top, S.side, S.belly));
    const part = (g, hex, m) => e.push(colored(g, hex, m));

    shade(new THREE.BoxGeometry(0.34, 0.34, 0.70), partMatrix(0, 0.25, -0.04));
    shade(new THREE.BoxGeometry(0.24, 0.20, 0.22), partMatrix(0, 0.35, 0.38));
    shade(new THREE.BoxGeometry(0.15, 0.12, 0.16), partMatrix(0, 0.28, 0.52));
    part(new THREE.BoxGeometry(0.12, 0.05, 0.15), S.jaw, partMatrix(0, 0.19, 0.50));
    for (const side of [-1, 1]) {
      part(new THREE.BoxGeometry(0.04, 0.025, 0.03), S.eye,
        partMatrix(side * 0.09, 0.37, 0.49));
      addTaper(e, [side * 0.07, 0.43, 0.33], 0.13, 0.04, 0.004, 4,
        -0.4, -side * 0.3, B_BONE);
      addTaper(e, [side * 0.07, 0.185, 0.50], 0.18, 0.034, 0.004, 4,
        0.3, -side * 0.65, B_BONE);
    }
    addTaper(e, [0, 0.23, -0.37], 0.22, 0.065, 0.008, 4, -2.2, 0, S.side);
    return mergeColoredGeometries(e);
  });
  group.add(new THREE.Mesh(bodyGeo, mat));

  const legGeo = cachedGeometry(`beast.simple.v3.leg.${skin}`, () =>
    mergeColoredGeometries([
      colored(new THREE.CylinderGeometry(0.065, 0.055, 0.14, 4), S.side, partMatrix(0, -0.07, 0)),
      colored(new THREE.CylinderGeometry(0.05, 0.055, 0.10, 4), S.foot, partMatrix(0, -0.19, 0))
    ]));
  beastFinish(group, mat, legGeo);
  return group;
}

// ---- Ultra ----------------------------------------------------------------

// One box in the skin's side colour, no legs. World-unit sizes (scale 1.0).
// riderMountHeight is derived from the ultra horse's convention, not
// measured: check the rider's seat at tier 4.
export function createUltraSimpleBeastMount(seed) {
  const group = new THREE.Group();
  const skin = rollBeastLook(seed).skin;
  const geo = cachedGeometry('ultraSimple.beast.mountGeo', () =>
    new THREE.BoxGeometry(0.46, 0.36, 1.0));
  const mat = cachedMaterial(`ultraSimple.beast.mountMat.${skin}`, () =>
    new THREE.MeshLambertMaterial({ color: BEAST_SKINS[skin].side }));
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.y = 0.17 + 0.18;
  group.add(mesh);
  group.userData.riderMountHeight = 0.45;
  return group;
}

// ===========================================================================
// WAR HOUND
// ===========================================================================

const H_DARK = 0x080606;
const H_BONE = 0xd8d0b0;

function houndFinish(group, mat, legGeo) {
  addLegPivots(group, mat, legGeo, [-0.075, 0.075], [-0.16, 0.12], 0.24);
  group.scale.setScalar(MOUNT_SCALE);
  group.userData.riderMountHeight = 0.30;
}

function houndMat() {
  return cachedMaterial('hound.vcMat', () =>
    new THREE.MeshLambertMaterial({ vertexColors: true }));
}

// ---- Medium ---------------------------------------------------------------

export function createMediumHoundBase(seed) {
  const group = new THREE.Group();
  const mat = houndMat();
  const look = rollHoundLook(seed);
  const H = HOUND_COATS[look.coat];

  const bodyGeo = cachedGeometry(`hound.medium.v3.body.${CAP_KEY}.${look.coat}`, () => {
    const e = [];
    const shade = (g, m) => e.push(shadedPart(g, m, H.top, H.side, H.belly));
    const part = (g, hex, m) => e.push(colored(g, hex, m));

    shade(capsule(0.10, 0.20, 2, 6), partMatrix(0, 0.26, 0.06, Math.PI / 2, 0, 0));
    shade(capsule(0.09, 0.14, 2, 6), partMatrix(0, 0.24, -0.16, Math.PI / 2, 0, 0));
    shade(new THREE.CylinderGeometry(0.06, 0.10, 0.20, 6),
      partMatrix(0, 0.34, 0.26, 0.9, 0, 0));
    // Skull, snout, jaw.
    shade(new THREE.SphereGeometry(1, 6, 5), scaledMatrix(0, 0.40, 0.40, 0.08, 0.062, 0.09));
    shade(new THREE.CylinderGeometry(0.03, 0.05, 0.16, 6),
      scaledMatrix(0, 0.365, 0.52, 1, 1, 0.75, Math.PI / 2 + 0.12, 0, 0));
    part(new THREE.CylinderGeometry(0.02, 0.035, 0.14, 5), H.jaw,
      scaledMatrix(0, 0.31, 0.51, 1, 1, 0.6, Math.PI / 2 + 0.03, 0, 0));
    part(new THREE.BoxGeometry(0.085, 0.012, 0.15), H_DARK, partMatrix(0, 0.332, 0.52));

    for (const side of [-1, 1]) {
      part(new THREE.BoxGeometry(0.07, 0.025, 0.05), H_DARK,
        partMatrix(side * 0.04, 0.435, 0.43, 0, 0, side * 0.3));
      addTaper(e, [side * 0.05, 0.445, 0.37], 0.09, 0.026, 0.004, 4,
        -1.0, -side * 0.4, H_DARK);
      addTaper(e, [side * 0.03, 0.328, 0.57], 0.05, 0.011, 0.002, 4, Math.PI, 0, H_BONE);
    }
    // Tail: two-segment whip.
    const mid = addTaper(e, [0, 0.235, -0.30], 0.14, 0.04, 0.022, 4, -1.9, 0, H.side);
    addTaper(e, mid, 0.18, 0.022, 0.004, 4, -2.6, 0, H.side);
    return mergeColoredGeometries(e);
  });
  group.add(new THREE.Mesh(bodyGeo, mat));

  // Glowing eyes: unlit, so they stay bright in any biome.
  const eyeMat = cachedMaterial(`hound.eyeMat.${look.eye}`, () =>
    new THREE.MeshBasicMaterial({ color: HOUND_EYES[look.eye] }));
  const eyeGeo = cachedGeometry('hound.medium.eyeGeo', () =>
    mergeGeometries([
      { geometry: new THREE.SphereGeometry(0.014, 4, 3), matrix: partMatrix(-0.047, 0.415, 0.472) },
      { geometry: new THREE.SphereGeometry(0.014, 4, 3), matrix: partMatrix(0.047, 0.415, 0.472) }
    ]));
  group.add(new THREE.Mesh(eyeGeo, eyeMat));

  const legGeo = cachedGeometry(`hound.medium.v3.leg.${look.coat}`, () =>
    mergeColoredGeometries([
      colored(new THREE.CylinderGeometry(0.034, 0.024, 0.12, 5), H.side, partMatrix(0, -0.06, 0)),
      colored(new THREE.CylinderGeometry(0.02, 0.016, 0.10, 4), H.paw, partMatrix(0, -0.17, 0)),
      colored(new THREE.SphereGeometry(1, 5, 4), H.paw,
        scaledMatrix(0, -0.224, 0.012, 0.026, 0.016, 0.034))
    ]));
  houndFinish(group, mat, legGeo);
  return group;
}

// ---- Simple ---------------------------------------------------------------

export function createSimpleHoundBase(seed) {
  const group = new THREE.Group();
  const mat = houndMat();
  const look = rollHoundLook(seed);
  const H = HOUND_COATS[look.coat];

  const bodyGeo = cachedGeometry(`hound.simple.v3.body.${look.coat}.${look.eye}`, () => {
    const e = [];
    const shade = (g, m) => e.push(shadedPart(g, m, H.top, H.side, H.belly));
    const part = (g, hex, m) => e.push(colored(g, hex, m));

    shade(new THREE.BoxGeometry(0.20, 0.20, 0.64), partMatrix(0, 0.26, -0.02));
    shade(new THREE.BoxGeometry(0.14, 0.11, 0.16), partMatrix(0, 0.40, 0.40));
    shade(new THREE.BoxGeometry(0.08, 0.08, 0.14), partMatrix(0, 0.365, 0.52, -0.12, 0, 0));
    for (const side of [-1, 1]) {
      part(new THREE.BoxGeometry(0.025, 0.02, 0.02), HOUND_EYES[look.eye],
        partMatrix(side * 0.05, 0.415, 0.48));
      addTaper(e, [side * 0.05, 0.445, 0.37], 0.08, 0.026, 0.004, 3,
        -1.0, -side * 0.4, H_DARK);
    }
    addTaper(e, [0, 0.235, -0.30], 0.30, 0.04, 0.004, 4, -2.2, 0, H.side);
    return mergeColoredGeometries(e);
  });
  group.add(new THREE.Mesh(bodyGeo, mat));

  const legGeo = cachedGeometry(`hound.simple.v3.leg.${look.coat}`, () =>
    mergeColoredGeometries([
      colored(new THREE.CylinderGeometry(0.03, 0.024, 0.14, 4), H.side, partMatrix(0, -0.07, 0)),
      colored(new THREE.CylinderGeometry(0.02, 0.02, 0.10, 4), H.paw, partMatrix(0, -0.19, 0))
    ]));
  houndFinish(group, mat, legGeo);
  return group;
}

// ---- Ultra ----------------------------------------------------------------

// One box in the coat's side colour, no legs. World-unit sizes (scale 1.0).
export function createUltraSimpleHoundBase(seed) {
  const group = new THREE.Group();
  const coat = rollHoundLook(seed).coat;
  const geo = cachedGeometry('ultraSimple.hound.geo', () =>
    new THREE.BoxGeometry(0.28, 0.34, 1.2));
  const mat = cachedMaterial(`ultraSimple.hound.mat.${coat}`, () =>
    new THREE.MeshLambertMaterial({ color: HOUND_COATS[coat].side }));
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(0, 0.34, 0.08);
  group.add(mesh);
  group.userData.riderMountHeight = 0.30;
  return group;
}