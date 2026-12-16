// ===== src/render/mesh/GoblinRags.js =====
// Tattered cloth for a humanoid body: a waist wrap with a hanging fringe,
// and an asymmetric drape slung over one side of the chest. Rendered in the
// OWNER'S TEAM COLOUR — the body mesh lerps toward race green, so the rags
// are the only place team identity survives on a goblin at battle zoom.
//
// WHY THIS IS A SEPARATE MODULE
// GoblinBodyBuilder owns anatomy: proportions, posture, silhouette. Rags are
// costume and must not know a goblin's leg length, and the body builder must
// not grow a second set of cloth constants. This module therefore asks the
// wearer for measurements only — the waist line, the radius there, and the
// chest profile — and can dress any biped with them.
//
// WHY TWO ENTRY POINTS
// The goblin torso is two lathes: a vertical pelvis and a tilted chest (see
// GoblinBodyBuilder). The waist wrap belongs to the vertical pelvis and is
// returned in body space; the chest drape belongs to the tilted chest and is
// returned in the slouch pivot's LOCAL space. The caller parents each piece
// to the right group — this module never guesses at the wearer's rig.
//
// MERGE STRATEGY
// Every rag piece uses the same per-instance material. The belt, the six
// fringe strips, and the two loincloth panels all merge into a single mesh
// per body (see MeshMerge.js) — one draw call for the entire costume
// instead of nine, with zero visual change. The chest drape remains a
// single mesh because it is a partial lathe.
//
// WHY THE MATERIAL IS DOUBLE-SIDED
// Every piece here is an open shell: an unclosed cylinder, a partial lathe, a
// flat panel. With FrontSide the inside of the drape would be invisible and
// you would see straight through the cloth. That flag is set here rather than
// by the caller because it is a property of the cloth, not of the wearer.
//
// Geometries are cached (see MeshCache.js) under a caller-supplied prefix, so
// two different races can wear rags without colliding in the cache. The
// material stays per-instance: SoldierView tints it toward black as HP drops.
import * as THREE from 'three';
import { cachedGeometry, cachedMaterial } from './MeshCache.js';
import { mergeGeometries, partMatrix } from './MeshMerge.js';
import { gridGeometry, flatShade, folds, tatter } from './GoblinCloth.js';
import { registerSway, swaySlot } from './GoblinClothSway.js';

// --- waist wrap proportions ------------------------------------------------
// Expressed as multiples of the wearer's waist radius, so the cloth scales
// with the body instead of needing retuning per race.

const BELT_RADIUS_SCALE    = 1.30;
const BELT_HEIGHT_SCALE    = 0.80;
const BELT_RADIAL_SEGMENTS = 10;

const TATTER_WIDTH_SCALE = 0.42;
const TATTER_DEPTH_SCALE = 0.14;
const TATTER_FLARE_RAD   = 0.18;

// One entry per hanging strip: angle around the waist (0 = front, turning
// toward the wearer's left) and length as a multiple of the waist radius.
// Both are deliberately uneven — a uniform fringe reads as a skirt, not as
// rags.
const TATTERS = [
  { angle:  0.00, length: 1.70 },
  { angle:  0.72, length: 1.25 },
  { angle: -0.72, length: 1.50 },
  { angle:  1.62, length: 1.05 },
  { angle: -1.62, length: 1.35 },
  { angle:  2.95, length: 1.65 }
];

// --- chest drape proportions -----------------------------------------------

const DRAPE_SEGMENTS = 8;

// --- material --------------------------------------------------------------

// Pure team colour, no race tint: the body is already 55% green, so leaving
// the rags unmixed is what keeps the team read legible on the model.
// Shared per team colour: nothing mutates the rag material per soldier, so
// every goblin of a team can use the same instance (fewer state changes).
export function createRagMaterial(teamColor) {
  return cachedMaterial(`goblinRags.mat.vc.${teamColor}`, () =>
    new THREE.MeshLambertMaterial({
      color: new THREE.Color(teamColor),
      // Baked shading (folds, grime) rides on vertex colours: see GoblinCloth.js.
      vertexColors: true,
      side: THREE.DoubleSide
    }));
}

// --- waist wrap ------------------------------------------------------------

// Belt plus fringe, in the wearer's body space (the frame of the vertical
// pelvis). Belt and every strip share the same rag material, so they merge
// into a single Mesh.
export function createWaistRags(ragMat, { waistY, waistRadius, cachePrefix, seed }) {
  // The measurements are part of the key, not just the prefix: elite and
  // slave goblins reuse the stock 'goblin' namespace, so a prefix alone can
  // hand one body the cloth cut for another waist.
  const slot = swaySlot(seed);
  const key = `${cachePrefix}.waistRagsGeo2.${waistY.toFixed(3)}.${waistRadius.toFixed(3)}.s${slot}`;
  const geo = cachedGeometry(key, () => registerSway(
    buildWaistRagsGeometry({ waistY, waistRadius }),
    // Belt (and the fringe tops tucked under it) stay put; the strips swing.
    { attachY: waistY - waistRadius * 0.48, hang: waistRadius * 1.5,
      amp: waistRadius * 0.20, slot }));

  return new THREE.Mesh(geo, ragMat);
}

// Tatter strip: a tapering sheet hanging from y = 0 down to y = L (local +Y is
// the hang direction, +Z faces outward). The hem is forked, the cloth swings
// outward as it falls and ripples, and the shade darkens toward the dirty end.
function tatterStrip(L, w, curve, seed) {
  return gridGeometry(4, 6, (u, v) => {
    const hw = w * 0.5 * (1 - 0.32 * v);
    const notch = 1 - Math.abs(2 * u - 1);
    const y = L * v * (1 - (0.14 + 0.10 * Math.abs(Math.sin(seed * 3.1))) * notch * v);
    const z = curve * v * v + w * 0.10 * v * folds(u * 3 + v * 2, seed);
    return [(u - 0.5) * 2 * hw, y, z];
  }, (u, v) => clamp(0.97 - 0.42 * v * v + 0.07 * folds(u * 4 + seed, seed)));
}

function clamp(s) { return Math.max(0.42, Math.min(1, s)); }

function buildWaistRagsGeometry({ waistY, waistRadius }) {
  const beltRadius = waistRadius * BELT_RADIUS_SCALE;
  const beltHeight = waistRadius * BELT_HEIGHT_SCALE;

  // Belt: a wrapped cloth band, fatter in the middle, riding a little higher
  // on one hip, with lumpy folds and light / dark bands where the wrap overlaps.
  const entries = [{
    geometry: gridGeometry(28, 4, (u, v) => {
      const th = u * Math.PI * 2;
      const r = beltRadius * (1 + 0.07 * Math.sin(v * Math.PI)) * (1 + 0.03 * folds(th, 0.5));
      const y = waistY + beltHeight * (0.5 - v) + beltHeight * 0.11 * Math.sin(th - 0.4)
        + beltHeight * 0.03 * folds(th * 2, 1.1);
      return [r * Math.sin(th), y, r * Math.cos(th)];
    }, (u, v) => {
      const wrap = ((u * 1.0 + v * 0.35) % 1);
      const overlap = wrap < 0.08 ? -0.22 : 0;
      return clamp(0.72 + 0.28 * Math.sin(v * Math.PI) + 0.07 * folds(u * Math.PI * 2) + overlap);
    })
  }];

  // Tops sit inside the belt's lower half, so each strip reads as tucked
  // under the belt rather than glued to its underside.
  const topY = waistY - beltHeight * 0.35;
  const outward = new THREE.Vector3();
  const hang = new THREE.Vector3();
  const quat = new THREE.Quaternion();
  const pos = new THREE.Vector3();
  const one = new THREE.Vector3(1, 1, 1);

  TATTERS.forEach((tatterDef, i) => {
    outward.set(Math.sin(tatterDef.angle), 0, Math.cos(tatterDef.angle));
    const length = waistRadius * tatterDef.length;
    hang.set(0, -1, 0)
      .multiplyScalar(Math.cos(TATTER_FLARE_RAD))
      .addScaledVector(outward, Math.sin(TATTER_FLARE_RAD))
      .normalize();
    pos.set(outward.x * beltRadius * 0.94, topY, outward.z * beltRadius * 0.94);
    quat.setFromRotationMatrix(panelBasis(hang, outward));
    entries.push({
      geometry: tatterStrip(length, waistRadius * TATTER_WIDTH_SCALE * 1.15,
        length * 0.10, i + 1),
      matrix: new THREE.Matrix4().compose(pos.clone(), quat.clone(), one)
    });
  });

  // Belt knot at the left hip with two dangling ends, so the wrap reads as
  // tied cloth rather than a plain band.
  const knotAngle = 0.38;
  outward.set(Math.sin(knotAngle), 0, Math.cos(knotAngle));
  const knotPos = new THREE.Vector3(
    outward.x * beltRadius * 1.0, waistY, outward.z * beltRadius * 1.0);
  const knot = new THREE.SphereGeometry(waistRadius * 0.17, 7, 6);
  knot.scale(1.2, 0.8, 1);
  entries.push({
    geometry: flatShade(knot, 0.8),
    matrix: new THREE.Matrix4().makeTranslation(knotPos.x, knotPos.y, knotPos.z)
  });
  [[0.10, 0.95, 7], [-0.04, 0.70, 8]].forEach(([dAng, len, sd]) => {
    const a = knotAngle + dAng;
    const o = new THREE.Vector3(Math.sin(a), 0, Math.cos(a));
    quat.setFromRotationMatrix(panelBasis(new THREE.Vector3(0, -1, 0), o));
    entries.push({
      geometry: tatterStrip(waistRadius * len, waistRadius * 0.30, waistRadius * len * 0.18, sd),
      matrix: new THREE.Matrix4().compose(
        new THREE.Vector3(o.x * beltRadius * 1.02, waistY - waistRadius * 0.05, o.z * beltRadius * 1.02),
        quat.clone(), one)
    });
  });

  return mergeGeometries(entries);
}


// --- chest drape -----------------------------------------------------------

// A partial lathe that follows the chest profile, pushed outward by `pad`.
// Because it reuses the wearer's own profile it hugs a tapering torso exactly
// — a cylinder or a torus would either float off the narrow end or sink into
// the wide one. phiStart/phiLength leave the rest of the chest bare, so the
// result reads as a slung cloth rather than a second belt.
//
// Returns null if the requested height range does not intersect the profile;
// callers should skip adding it rather than crash on a degenerate lathe.
export function createChestDrape(ragMat, {
  profile, pad, yFrom, yTo, phiStart, phiLength, cacheKey
}) {
  const slice = offsetProfileSlice(profile, yFrom, yTo, pad);
  if (slice.length < 2) return null;

  const geo = cachedGeometry(cacheKey, () =>
    new THREE.LatheGeometry(slice, DRAPE_SEGMENTS, phiStart, phiLength));

  return new THREE.Mesh(geo, ragMat);
}

// --- loincloth -------------------------------------------------------------

// A pair of curved panels hanging from the belt: one across the front of the
// pelvis, one across the back. Both are arcs of a cylinder — a flat box panel
// would read as a board, while a full cylinder would be a skirt. A partial
// arc keeps the pelvis open at the sides, which is what distinguishes a
// loincloth from a skirt at silhouette distance.
//
// Front and back panels are rigidly attached and share one material, so they
// merge into a single Mesh.
export function createLoincloth(ragMat, {
  waistY, waistRadius, cachePrefix, seed,
  lengthScale = 1.9,
  arcRad      = 1.10,
  flare       = 1.35
}) {
  // Same reasoning as createWaistRags: the cut parameters belong in the key,
  // so two builds that share a prefix cannot wear each other's loincloth.
  const slot = swaySlot(seed);
  const key = `${cachePrefix}.loinclothGeo2.${waistY.toFixed(3)}.${waistRadius.toFixed(3)}`
    + `.${lengthScale}.${arcRad}.${flare}.s${slot}`;
  const geo = cachedGeometry(key, () => registerSway(
    buildLoinclothGeometry({ waistY, waistRadius, lengthScale, arcRad, flare }),
    { attachY: waistY - waistRadius * 0.15, hang: waistRadius * lengthScale,
      amp: waistRadius * 0.16, slot }));

  return new THREE.Mesh(geo, ragMat);
}

function buildLoinclothGeometry({ waistY, waistRadius, lengthScale, arcRad, flare }) {
  const height    = waistRadius * lengthScale;
  const topRadius = waistRadius * BELT_RADIUS_SCALE;

  // One panel: an arc of a tapering cylinder with soft vertical folds that
  // deepen toward the hem, a ragged hem line, corners that droop shorter, and
  // grime that darkens the cloth toward the bottom. `seed` makes the front and
  // back panels different cloth.
  const panel = (seed) => gridGeometry(18, 7, (u, v) => {
    const th = (u - 0.5) * arcRad;
    const f = folds(th * 3 + seed, seed);
    const r = topRadius * (1 + (flare - 1) * v) * (1 + 0.075 * f * Math.pow(v, 1.1));
    const edge = 1 - Math.sin(u * Math.PI);          // 1 at the sides
    const hem = tatter(th * 2.2, seed);
    const drop = v * (1 - 0.16 * edge * v - 0.20 * hem * v * v);
    const y = waistY - height * drop;
    return [r * Math.sin(th), y, r * Math.cos(th)];
  }, (u, v) => {
    const th = (u - 0.5) * arcRad;
    const f = folds(th * 3 + seed, seed);
    const tuck = v < 0.10 ? 0.7 + 3 * v : 1;         // shadow under the belt
    return clamp((0.98 - 0.40 * v * v + 0.12 * f * v) * tuck);
  });

  // Back panel: same arc rotated 180° about Y. Rotating the geometry (not
  // scaling by -1 on Z) keeps the winding order intact.
  return mergeGeometries([
    { geometry: panel(0.0) },
    {
      geometry: panel(2.3),
      matrix: new THREE.Matrix4().makeRotationY(Math.PI)
    }
  ]);
}


// --- profile slicing -------------------------------------------------------

// Radius of a lathe profile at an arbitrary height, by linear interpolation
// between the two vertices that bracket it. Returns 0 outside the profile.
function profileRadiusAt(profile, y) {
  for (let i = 0; i < profile.length - 1; i++) {
    const a = profile[i];
    const b = profile[i + 1];
    if (b.y < y || a.y > y) continue;
    const dy = b.y - a.y;
    if (dy <= 0) continue;
    return a.x + (b.x - a.x) * ((y - a.y) / dy);
  }
  return 0;
}

// Slice the profile between two heights and push every point outward by
// `pad`. The endpoints are interpolated so the drape's top and bottom edges
// land exactly where the caller asked, not on the nearest profile vertex.
// Zero-radius vertices (the profile's closed caps) are dropped.
function offsetProfileSlice(profile, yFrom, yTo, pad) {
  const slice = [new THREE.Vector2(profileRadiusAt(profile, yFrom) + pad, yFrom)];

  for (const point of profile) {
    if (point.y > yFrom && point.y < yTo && point.x > 0) {
      slice.push(new THREE.Vector2(point.x + pad, point.y));
    }
  }

  slice.push(new THREE.Vector2(profileRadiusAt(profile, yTo) + pad, yTo));
  return slice;
}

// --- orientation helper ----------------------------------------------------

// Orthonormal frame for a flat panel: local +Y runs along `along` (the hang
// direction), local +Z faces `outward`. A basis is used instead of Euler
// angles because the panel has to satisfy two constraints at once — hang
// this way AND face that way — and a basis states exactly those two things.
const _yAxis = new THREE.Vector3();
const _zAxis = new THREE.Vector3();
const _xAxis = new THREE.Vector3();
const _basis = new THREE.Matrix4();

function panelBasis(along, outward) {
  _yAxis.copy(along).normalize();
  _zAxis.copy(outward).addScaledVector(_yAxis, -outward.dot(_yAxis)).normalize();
  _xAxis.copy(_yAxis).cross(_zAxis);
  return _basis.makeBasis(_xAxis, _yAxis, _zAxis);
}