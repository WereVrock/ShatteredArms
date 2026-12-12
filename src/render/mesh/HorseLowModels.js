// ===== src/render/mesh/HorseLowModels.js =====
// LOD tiers 3 (Simple) and 4 (Abstracted) of the horse, and tiers 2-4 of the
// skeleton horse. All follow the DETAILED horse's proportions (HorseBuilder):
// same torso span, neck and head angle, tail, leg positions, 1.4 scale and
// rider seat (0.50), so nothing changes shape or height when the tier swaps.
//
//   Simple: faceted barrel, neck, two-box head, ears, mane, tail, legs on pivots.
//   Ultra : the same silhouette in one mesh, legs baked in (no animation).
import * as THREE from 'three';
import { cachedGeometry, cachedMaterial } from './MeshCache.js';
import { mergeGeometries, mergeColoredGeometries, partMatrix } from './MeshMerge.js';
import { colored, shadedPart, addTaper } from './MountParts.js';
import { HORSE_COATS, rollHorseLook } from './HorseBuilder.js';
import { rollSkeletonHorseLook } from './SkeletonHorseBuilder.js';

const MOUNT_SCALE = 1.4;
const RIDER_MOUNT_HEIGHT = 0.50;
const LEG_TOP_Y = 0.32;
const LEG_X = 0.1;
const LEG_Z = 0.18;
const SOCK = 0xd8d2c4;

// Barrel profiles, rump to chest: [radius, z, centre y].
const BARREL = [
  [0.001, -0.38, 0.41], [0.115, -0.33, 0.40], [0.142, -0.18, 0.40], [0.135, -0.03, 0.40],
  [0.165, 0.11, 0.41], [0.130, 0.23, 0.42], [0.001, 0.29, 0.43]
];
const BARREL_FAR = [BARREL[0], BARREL[1], BARREL[3], BARREL[4], BARREL[6]];

// Faceted barrel along +Z. A lathe spins about Y, so it is built upright and
// laid down; each ring is then lifted to its own centre height.
function barrel(profile, sides) {
  const g = new THREE.LatheGeometry(profile.map(([r, z]) => new THREE.Vector2(r, z)), sides);
  g.rotateX(Math.PI / 2);
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const z = pos.getZ(i);
    const ring = profile.find((p) => Math.abs(p[1] - z) < 1e-4) || profile[0];
    pos.setXYZ(i, pos.getX(i) * 1.08, pos.getY(i) + ring[2], z);
  }
  g.computeVertexNormals();
  return g;
}

function horseMaterial() {
  return cachedMaterial('horse.vcMat', () =>
    new THREE.MeshLambertMaterial({ vertexColors: true }));
}

function finish(group) {
  group.scale.setScalar(MOUNT_SCALE);
  group.userData.riderMountHeight = RIDER_MOUNT_HEIGHT;
  return group;
}

// --- Simple (tier 3) ------------------------------------------------------

export function createSimpleHorseBase(seed) {
  const look = rollHorseLook(seed);
  const C = HORSE_COATS[look.coat];
  const group = new THREE.Group();
  const mat = horseMaterial();

  const body = cachedGeometry(`horse.low3.body.${look.coat}`, () => {
    const e = [];
    const shade = (g, m) => e.push(shadedPart(g, m, C.top, C.side, C.belly));
    shade(barrel(BARREL, 6));
    shade(new THREE.CylinderGeometry(0.075, 0.115, 0.32, 5), partMatrix(0, 0.55, 0.22, 0.75, 0, 0));
    shade(new THREE.BoxGeometry(0.11, 0.14, 0.15), partMatrix(0, 0.735, 0.375, 0.5, 0, 0));
    e.push(colored(new THREE.BoxGeometry(0.09, 0.10, 0.20), C.muzzle,
      partMatrix(0, 0.6775, 0.48, 0.55, 0, 0)));
    for (const side of [-1, 1]) {
      addTaper(e, [side * 0.04, 0.80, 0.345], 0.105, 0.028, 0.004, 3, 0.3, -side * 0.12, C.points);
    }
    e.push(colored(new THREE.BoxGeometry(0.04, 0.32, 0.08), C.points,
      partMatrix(0, 0.625, 0.16, 0.75, 0, 0)));
    const dockTip = addTaper(e, [0, 0.505, -0.33], 0.07, 0.04, 0.035, 4, -2.0, 0, C.points);
    addTaper(e, dockTip, 0.26, 0.044, 0.008, 4, -2.8, 0, C.points);
    return mergeColoredGeometries(e);
  });
  group.add(new THREE.Mesh(body, mat));

  // Pivot-relative legs: top at Y = 0, hoof bottom at Y = -0.32.
  const legGeo = (sock) => cachedGeometry(`horse.low3.leg.${look.coat}.${sock ? 1 : 0}`, () =>
    mergeColoredGeometries([
      colored(new THREE.CylinderGeometry(0.046, 0.03, 0.17, 4), C.side, partMatrix(0, -0.075, 0)),
      colored(new THREE.CylinderGeometry(0.027, 0.024, 0.12, 4), sock ? SOCK : C.lower,
        partMatrix(0, -0.215, 0)),
      colored(new THREE.CylinderGeometry(0.028, 0.038, 0.045, 4), C.hoof, partMatrix(0, -0.2975, 0))
    ]));

  const horseLegs = {};
  let legIndex = 0;
  for (const lx of [-LEG_X, LEG_X]) {
    for (const lz of [-LEG_Z, LEG_Z]) {
      const pivot = new THREE.Group();
      pivot.position.set(lx, LEG_TOP_Y, lz);
      pivot.add(new THREE.Mesh(legGeo(look.socks[legIndex++]), mat));
      group.add(pivot);
      horseLegs[(lz > 0 ? 'f' : 'b') + (lx < 0 ? 'l' : 'r')] = pivot;
    }
  }
  group.userData.horseLegs = horseLegs;
  return finish(group);
}

// --- Ultra (tier 4) -------------------------------------------------------

export function createUltraSimpleHorseBase(seed) {
  const coat = rollHorseLook(seed).coat;
  const C = HORSE_COATS[coat];
  const group = new THREE.Group();

  const geo = cachedGeometry(`horse.low4.${coat}`, () => {
    const e = [];
    const shade = (g, m) => e.push(shadedPart(g, m, C.top, C.side, C.belly));
    shade(barrel(BARREL_FAR, 6));
    shade(new THREE.CylinderGeometry(0.075, 0.115, 0.32, 4, 1, true),
      partMatrix(0, 0.55, 0.22, 0.75, 0, 0));
    shade(new THREE.BoxGeometry(0.105, 0.12, 0.29), partMatrix(0, 0.71, 0.43, 0.52, 0, 0));
    // Ears, mane and tail in the dark point colour.
    e.push(colored(new THREE.BoxGeometry(0.09, 0.08, 0.025), C.points,
      partMatrix(0, 0.83, 0.34, 0.3, 0, 0)));
    e.push(colored(new THREE.BoxGeometry(0.04, 0.32, 0.08), C.points,
      partMatrix(0, 0.625, 0.16, 0.75, 0, 0)));
    addTaper(e, [0, 0.52, -0.33], 0.31, 0.05, 0.012, 3, -2.65, 0, C.points);
    for (const lx of [-LEG_X, LEG_X]) {
      for (const lz of [-LEG_Z, LEG_Z]) {
        e.push(colored(new THREE.CylinderGeometry(0.048, 0.03, 0.17, 4, 1, true), C.side,
          partMatrix(lx, LEG_TOP_Y - 0.075, lz)));
        e.push(colored(new THREE.CylinderGeometry(0.03, 0.033, 0.16, 4, 1, true), C.lower,
          partMatrix(lx, LEG_TOP_Y - 0.24, lz)));
      }
    }
    return mergeColoredGeometries(e);
  });
  group.add(new THREE.Mesh(geo, horseMaterial()));
  return finish(group);
}

// --- Skeleton horse (tiers 2-4) -------------------------------------------

// Spine, open rib rings, the four hip / shoulder plates, neck, skull and tail,
// in the bone shade the same horse has up close (SkeletonHorseBuilder).
// d: ribs (count), ribSeg (ring corners), leg (thickness), animated (pivots).
function buildSkeletonHorse(d, seed) {
  const bone = rollSkeletonHorseLook(seed).bone;
  const group = new THREE.Group();
  const mat = cachedMaterial(`horse.low.boneMat.${bone}`, () =>
    new THREE.MeshLambertMaterial({ color: bone }));
  const legGeo = () => new THREE.BoxGeometry(d.leg, LEG_TOP_Y, d.leg);

  const body = cachedGeometry(`horse.low.skeleton.${d.key}`, () => {
    const e = [];
    const box = (w, h, depth, x, y, z, rx = 0, rz = 0) =>
      e.push({ geometry: new THREE.BoxGeometry(w, h, depth), matrix: partMatrix(x, y, z, rx, 0, rz) });
    box(0.035, 0.035, 0.58, 0, 0.465, -0.03);
    for (let i = 0; i < d.ribs; i++) {
      const t = i / (d.ribs - 1);
      e.push({
        geometry: new THREE.TorusGeometry(0.078 * (1 - t * 0.4), 0.009, 3, d.ribSeg),
        matrix: partMatrix(0, 0.40, 0.12 - t * 0.22)
      });
    }
    for (const z of [-LEG_Z, LEG_Z]) {
      for (const side of [-1, 1]) box(0.035, 0.19, 0.06, side * 0.055, 0.39, z, 0, side * 0.6);
    }
    box(0.04, 0.32, 0.04, 0, 0.56, 0.23, 0.75);
    box(0.08, 0.085, 0.27, 0, 0.73, 0.43, 0.35);
    box(0.025, 0.025, 0.26, 0, 0.40, -0.42, -0.65);
    if (!d.animated) {
      for (const x of [-LEG_X, LEG_X]) {
        for (const z of [-LEG_Z, LEG_Z]) {
          e.push({ geometry: legGeo(), matrix: partMatrix(x, LEG_TOP_Y / 2, z) });
        }
      }
    }
    return mergeGeometries(e);
  });
  group.add(new THREE.Mesh(body, mat));

  if (d.animated) {
    const leg = cachedGeometry(`horse.low.skeletonLeg.${d.key}`, () =>
      legGeo().translate(0, -LEG_TOP_Y / 2, 0));
    const horseLegs = {};
    for (const lx of [-LEG_X, LEG_X]) {
      for (const lz of [-LEG_Z, LEG_Z]) {
        const pivot = new THREE.Group();
        pivot.position.set(lx, LEG_TOP_Y, lz);
        pivot.add(new THREE.Mesh(leg, mat));
        group.add(pivot);
        horseLegs[(lz > 0 ? 'f' : 'b') + (lx < 0 ? 'l' : 'r')] = pivot;
      }
    }
    group.userData.horseLegs = horseLegs;
  }
  return finish(group);
}

export function createMediumSkeletonHorseBase(seed) {
  return buildSkeletonHorse({ key: 'm', ribs: 5, ribSeg: 7, leg: 0.03, animated: true }, seed);
}

export function createSimpleSkeletonHorseBase(seed) {
  return buildSkeletonHorse({ key: 's', ribs: 3, ribSeg: 5, leg: 0.034, animated: true }, seed);
}

export function createUltraSimpleSkeletonHorseBase(seed) {
  return buildSkeletonHorse({ key: 'u', ribs: 3, ribSeg: 4, leg: 0.042, animated: false }, seed);
}
