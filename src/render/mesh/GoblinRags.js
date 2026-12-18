// ===== src/render/mesh/GoblinRags.js =====
// Tattered cloth for a humanoid body: a waist wrap with hanging strips, and a
// loincloth. The cloth is DIRTY SCAVENGED CLOTH in a per-goblin colour (the
// caller passes a cloth material, see GoblinCloth.clothMaterial). Team identity
// does NOT live here any more: it is carried by the marks sewn onto the rags
// (GoblinTeamMarks.js: a stripe on the front flap and a pennant on the belt)
// and by the chest sash.
//
// WHY TWO ENTRY POINTS
// The waist wrap belongs to the vertical pelvis and is returned in body space;
// the chest pieces belong to the tilted chest (GoblinLook / GoblinHide). This
// module never guesses at the wearer's rig: it asks for the waist line and radius.
//
// KITS
// A goblin's rags are one of four cuts (`KITS`), picked from its seed
// (GoblinLook.rollGoblinKit): tied wrap, hide flap, shreds, double wrap. Each
// is an asymmetric, open-sided arrangement of FEW LARGE pieces rather than a
// ring of identical strips, so the silhouette does not read as a skirt. The kit
// is part of the geometry cache key, so a kit is one shared geometry per body
// shape and sway slot.
//
// MERGE STRATEGY
// Belt, strips, knot and loincloth panels share one material and each entry
// point returns ONE mesh. Both are open shells, so the cloth material is
// double sided.
import * as THREE from 'three';
import { cachedGeometry, cachedMaterial } from './MeshCache.js';
import { mergeGeometries } from './MeshMerge.js';
import { gridGeometry, flatShade, folds, tatter } from './GoblinCloth.js';
import { registerSway, swaySlot } from './GoblinClothSway.js';

// Team-colour material (marks, chest sash). Kept here because the elite, slave
// and medium builders already import it from this module.
export function createRagMaterial(teamColor) {
  return cachedMaterial(`goblinRags.mat.vc.${teamColor}`, () =>
    new THREE.MeshLambertMaterial({
      color: new THREE.Color(teamColor),
      vertexColors: true,
      side: THREE.DoubleSide
    }));
}

// --- proportions (multiples of the wearer's waist radius) -------------------

export const BELT_RADIUS_SCALE = 1.30;
const BELT_HEIGHT_SCALE    = 0.80;

const TATTER_WIDTH_SCALE = 0.48;
const TATTER_FLARE_RAD   = 0.20;

// Sway strength. Large on purpose: the old values moved the hem about 2 cm and
// nobody could see it. Strips and panels swing a good part of their own length.
export const SWAY_AMP_STRIP = 0.62;
export const SWAY_AMP_PANEL = 0.52;

// angle: 0 = front, turning toward the wearer's left. length: x waist radius.
// w: width multiplier. Every kit is uneven and open at least on one side.
export const KITS = [
  { // 0: tied wrap, strips on one side and the back, knot at the left hip
    name: 'wrap', belts: 1, knot: 0.45, tails: true,
    frontLen: 1.0, backLen: 0.85, arcK: 1.0,
    tatters: [
      { angle:  0.62, length: 1.75, w: 1.0 },
      { angle:  1.40, length: 1.30, w: 0.9 },
      { angle:  2.90, length: 1.65, w: 1.0 },
      { angle: -1.55, length: 0.95, w: 0.8 }
    ]
  },
  { // 1: hide flap, one big pelt on the left hip, no back panel
    name: 'pelt', belts: 1, knot: -0.55, tails: false,
    frontLen: 1.0, backLen: 0, arcK: 0.9,
    tatters: [
      { angle:  1.20, length: 2.05, w: 2.3 },
      { angle: -1.35, length: 1.00, w: 0.8 },
      { angle: -2.70, length: 1.35, w: 1.0 }
    ]
  },
  { // 2: shreds, many thin uneven strips, narrow flaps
    name: 'shreds', belts: 1, knot: 2.2, tails: true,
    frontLen: 0.9, backLen: 1.15, arcK: 0.78,
    tatters: [
      { angle: -0.95, length: 1.95, w: 0.55 },
      { angle: -0.32, length: 1.30, w: 0.50 },
      { angle:  0.40, length: 1.80, w: 0.55 },
      { angle:  1.05, length: 1.20, w: 0.50 },
      { angle:  2.25, length: 1.65, w: 0.60 },
      { angle: -2.35, length: 1.10, w: 0.50 }
    ]
  },
  { // 3: double wrap, short apron in front, one very long tail behind
    name: 'double', belts: 2, knot: -1.0, tails: true,
    frontLen: 0.65, backLen: 1.2, arcK: 1.0,
    tatters: [
      { angle: -2.50, length: 2.25, w: 1.1 },
      { angle:  1.50, length: 1.10, w: 0.9 }
    ]
  }
];

export function kitOf(kit) {
  return KITS[(kit | 0) % KITS.length] || KITS[0];
}

function clamp(s) { return Math.max(0.50, Math.min(1, s)); }

// --- waist wrap ------------------------------------------------------------

export function createWaistRags(ragMat, { waistY, waistRadius, cachePrefix, seed, kit = 0 }) {
  const slot = swaySlot(seed);
  const k = kit | 0;
  // The measurements are part of the key, not just the prefix: elite and
  // slave goblins reuse the stock 'goblin' namespace.
  const key = `${cachePrefix}.waistRagsGeo3.k${k}.${waistY.toFixed(3)}.${waistRadius.toFixed(3)}.s${slot}`;
  const geo = cachedGeometry(key, () => registerSway(
    buildWaistRagsGeometry({ waistY, waistRadius, kit: kitOf(k) }),
    // Belt (and the strip tops tucked under it) stay put; the strips swing.
    { attachY: waistY - waistRadius * 0.30, hang: waistRadius * 1.3,
      amp: waistRadius * SWAY_AMP_STRIP, slot }));
  return new THREE.Mesh(geo, ragMat);
}

// Tatter strip: a tapering sheet hanging from y = 0 down to y = L (local +Y is
// the hang direction, +Z faces outward). Forked hem, swings outward as it
// falls, ripples. A stained patch is baked in as darker shade.
function tatterStrip(L, w, curve, seed) {
  const patchV = 0.28 + 0.12 * Math.abs(Math.sin(seed * 2.3));
  const patchU = 0.25 + 0.30 * Math.abs(Math.sin(seed * 1.7));
  return gridGeometry(4, 7, (u, v) => {
    const hw = w * 0.5 * (1 - 0.32 * v);
    const notch = 1 - Math.abs(2 * u - 1);
    const y = L * v * (1 - (0.14 + 0.10 * Math.abs(Math.sin(seed * 3.1))) * notch * v);
    const z = curve * v * v + w * 0.10 * v * folds(u * 3 + v * 2, seed);
    return [(u - 0.5) * 2 * hw, y, z];
  }, (u, v) => {
    const patch = Math.abs(u - patchU) < 0.22 && Math.abs(v - patchV) < 0.13 ? -0.20 : 0;
    return clamp(0.97 - 0.40 * v * v + 0.07 * folds(u * 4 + seed, seed) + patch);
  });
}

function buildWaistRagsGeometry({ waistY, waistRadius, kit }) {
  const beltRadius = waistRadius * BELT_RADIUS_SCALE;
  const beltHeight = waistRadius * BELT_HEIGHT_SCALE;

  // Belt: wrapped cloth band, fatter in the middle, riding a little higher on
  // one hip, with light / dark bands where the wrap overlaps.
  const beltGrid = (yOff, hScale, rScale, phase) => gridGeometry(28, 4, (u, v) => {
    const th = u * Math.PI * 2;
    const r = beltRadius * rScale * (1 + 0.07 * Math.sin(v * Math.PI)) * (1 + 0.03 * folds(th, 0.5 + phase));
    const y = waistY + yOff + beltHeight * hScale * (0.5 - v)
      + beltHeight * 0.11 * Math.sin(th - 0.4 + phase) + beltHeight * 0.03 * folds(th * 2, 1.1 + phase);
    return [r * Math.sin(th), y, r * Math.cos(th)];
  }, (u, v) => {
    const wrap = ((u * 1.0 + v * 0.35 + phase * 0.1) % 1);
    const overlap = wrap < 0.08 ? -0.22 : 0;
    return clamp(0.74 + 0.26 * Math.sin(v * Math.PI) + 0.07 * folds(u * Math.PI * 2) + overlap);
  });

  const entries = [{ geometry: beltGrid(0, 1, 1, 0) }];
  if (kit.belts > 1) {
    // Second turn of the wrap, lower and a touch tighter.
    entries.push({ geometry: beltGrid(-beltHeight * 0.62, 0.8, 0.985, 1.7) });
  }

  const topY = waistY - beltHeight * 0.35;
  const outward = new THREE.Vector3();
  const hang = new THREE.Vector3();
  const quat = new THREE.Quaternion();
  const pos = new THREE.Vector3();
  const one = new THREE.Vector3(1, 1, 1);

  kit.tatters.forEach((def, i) => {
    outward.set(Math.sin(def.angle), 0, Math.cos(def.angle));
    const length = waistRadius * def.length;
    hang.set(0, -1, 0)
      .multiplyScalar(Math.cos(TATTER_FLARE_RAD))
      .addScaledVector(outward, Math.sin(TATTER_FLARE_RAD))
      .normalize();
    pos.set(outward.x * beltRadius * 0.94, topY, outward.z * beltRadius * 0.94);
    quat.setFromRotationMatrix(panelBasis(hang, outward));
    entries.push({
      geometry: tatterStrip(length, waistRadius * TATTER_WIDTH_SCALE * def.w, length * 0.10, i + 1),
      matrix: new THREE.Matrix4().compose(pos.clone(), quat.clone(), one)
    });
  });

  // Belt knot with two dangling ends, so the wrap reads as tied cloth.
  const knotAngle = kit.knot;
  outward.set(Math.sin(knotAngle), 0, Math.cos(knotAngle));
  const knot = new THREE.SphereGeometry(waistRadius * 0.17, 7, 6);
  knot.scale(1.2, 0.8, 1);
  entries.push({
    geometry: flatShade(knot, 0.8),
    matrix: new THREE.Matrix4().makeTranslation(
      outward.x * beltRadius, waistY, outward.z * beltRadius)
  });
  if (kit.tails) {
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
  }
  return mergeGeometries(entries);
}

// --- loincloth -------------------------------------------------------------

// Position of the point (u, v) on a loincloth panel: an arc of a tapering
// cylinder with soft folds that deepen toward the hem, a ragged hem and
// drooping corners. Shared with GoblinTeamMarks, whose stripe has to lie on the
// same surface.
export function loinclothPanelPoint({ waistY, waistRadius, height, arc, flare }, seed) {
  const topRadius = waistRadius * BELT_RADIUS_SCALE;
  return (u, v) => {
    const th = (u - 0.5) * arc;
    const f = folds(th * 3 + seed, seed);
    const r = topRadius * (1 + (flare - 1) * v) * (1 + 0.075 * f * Math.pow(v, 1.1));
    const edge = 1 - Math.sin(u * Math.PI);
    const hem = tatter(th * 2.2, seed);
    const drop = v * (1 - 0.16 * edge * v - 0.20 * hem * v * v);
    return [r * Math.sin(th), waistY - height * drop, r * Math.cos(th)];
  };
}

// Front and back flap, both open at the sides. Kits shorten / drop / narrow
// them (frontLen, backLen, arcK).
// cover (LOD 1000): both flaps always exist and reach below the groin.
export function loinclothDims({ waistY, waistRadius, lengthScale, arcRad, flare, kit, cover = false }) {
  const k = kitOf(kit);
  const frontLen = cover ? Math.max(k.frontLen, 1.0) : k.frontLen;
  const backLen = cover ? Math.max(k.backLen, 0.95) : k.backLen;
  return {
    front: { waistY, waistRadius, flare, arc: arcRad * k.arcK, height: waistRadius * lengthScale * frontLen },
    back: backLen > 0
      ? { waistY, waistRadius, flare, arc: arcRad * k.arcK * 0.8, height: waistRadius * lengthScale * backLen }
      : null
  };
}

export function createLoincloth(ragMat, {
  waistY, waistRadius, cachePrefix, seed, kit = 0,
  lengthScale = 1.9,
  arcRad      = 1.10,
  flare       = 1.35,
  cover       = false
}) {
  const slot = swaySlot(seed);
  const k = kit | 0;
  const key = `${cachePrefix}.loinclothGeo3.k${k}.${waistY.toFixed(3)}.${waistRadius.toFixed(3)}`
    + `.${lengthScale}.${arcRad}.${flare}${cover ? '.cover' : ''}.s${slot}`;
  const geo = cachedGeometry(key, () => registerSway(
    buildLoinclothGeometry(loinclothDims({ waistY, waistRadius, lengthScale, arcRad, flare, kit: k, cover })),
    { attachY: waistY - waistRadius * 0.15, hang: waistRadius * lengthScale,
      amp: waistRadius * SWAY_AMP_PANEL, slot }));
  return new THREE.Mesh(geo, ragMat);
}

function buildLoinclothGeometry({ front, back }) {
  // Grime darkens the cloth toward the hem; a stitched patch sits low on one
  // side. `seed` makes the front and back panels different cloth.
  const panel = (dims, seed) => {
    const point = loinclothPanelPoint(dims, seed);
    return gridGeometry(18, 7, point, (u, v) => {
      const th = (u - 0.5) * dims.arc;
      const f = folds(th * 3 + seed, seed);
      const tuck = v < 0.10 ? 0.7 + 3 * v : 1;         // shadow under the belt
      const patch = Math.abs(u - (0.28 + 0.1 * seed % 0.4)) < 0.14 && Math.abs(v - 0.55) < 0.15 ? -0.2 : 0;
      return clamp((0.98 - 0.38 * v * v + 0.12 * f * v + patch) * tuck);
    });
  };
  const entries = [{ geometry: panel(front, 0.0) }];
  if (back) {
    // Rotating the geometry (not scaling by -1) keeps the winding order.
    entries.push({ geometry: panel(back, 2.3), matrix: new THREE.Matrix4().makeRotationY(Math.PI) });
  }
  return mergeGeometries(entries);
}

// --- profile helper (used by the chest hide) --------------------------------

// Radius of a lathe profile at an arbitrary height, by linear interpolation
// between the two vertices that bracket it. Returns 0 outside the profile.
export function profileRadiusAt(profile, y) {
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

// --- orientation helper ----------------------------------------------------

// Orthonormal frame for a flat panel: local +Y runs along `along` (the hang
// direction), local +Z faces `outward`.
const _yAxis = new THREE.Vector3();
const _zAxis = new THREE.Vector3();
const _xAxis = new THREE.Vector3();
const _basis = new THREE.Matrix4();

export function panelBasis(along, outward) {
  _yAxis.copy(along).normalize();
  _zAxis.copy(outward).addScaledVector(_yAxis, -outward.dot(_yAxis)).normalize();
  _xAxis.copy(_yAxis).cross(_zAxis);
  return _basis.makeBasis(_xAxis, _yAxis, _zAxis);
}
