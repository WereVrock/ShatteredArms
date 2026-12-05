// ===== src/render/mesh/HumanLook.js =====
// Per-soldier "look" for human (blob) soldiers: trousers, belt, cloth and
// metal colours picked from handpicked palettes, plus the clothing/armor
// geometry those colours are applied to. Team colour stays on the upper
// torso (see BlobBodyBuilder / MediumHumanBody / LowHumanBodies), so the team
// colour stays dominant.
//
// SHAPE
// The torso is a nearly straight trunk (hips only slightly wider than the
// shoulders). Below the belt the trunk is covered by a pants-coloured band
// and the legs use the same colour, so the lower body reads as trousers, not
// as a skirt. There are NO skirts of any kind.
//
// DETERMINISM
// A look is rolled from (helmetType, seed). SoldierView passes soldier.id via
// SoldierMeshFactory.setSeed, so a soldier keeps the same look when the LOD
// tier rebuilds its model. With no seed the look is random. APPEND new rolls
// at the end of rollHumanLook only.
//
// PERFORMANCE
// - Outfit geometries are cached per armor tier and merged by material.
// - Colour travels per instance in SoldierInstancer, so more colours never add
//   draw calls.
// - Template materials returned here are shared and never mutated. They carry
//   userData.tintGroup, which makes ExtraTints.js (called from SoldierView)
//   find them and swap them for shared HP-tinted materials.
import * as THREE from 'three';
import { cachedGeometry, cachedMaterial } from './MeshCache.js';
import { mergeGeometries, partMatrix } from './MeshMerge.js';

// ---------------------------------------------------------------------------
// shared torso shape (single source of truth for every human tier)
// ---------------------------------------------------------------------------

export const HUMAN_TORSO_BOTTOM_Y = 0.25;
export const HUMAN_TORSO_TOP_Y = 1.05;
// Belt line. Was 0.40; raised a little.
export const HUMAN_BELT_Y = 0.46;

// [radius, y]. Hips 0.175 -> shoulders 0.158: a nearly straight trunk.
const TORSO_POINTS = [
  [0.175, 0.25],
  [0.172, 0.37],
  [0.170, 0.51],
  [0.165, 0.67],
  [0.158, 0.83],  // shoulder
  [0.143, 0.87],  // shoulder top
  [0.110, 0.91],  // neck base
  [0.085, 0.98],  // neck
  [0.075, 1.05]   // neck top
];

// Lathe profile (axis points included).
export function humanTorsoProfile() {
  const pts = [new THREE.Vector2(0, HUMAN_TORSO_BOTTOM_Y)];
  for (const [r, y] of TORSO_POINTS) pts.push(new THREE.Vector2(r, y));
  pts.push(new THREE.Vector2(0, HUMAN_TORSO_TOP_Y));
  return pts;
}

export function humanTorsoRadiusAt(y) {
  const first = TORSO_POINTS[0];
  const last = TORSO_POINTS[TORSO_POINTS.length - 1];
  if (y <= first[1]) return first[0];
  if (y >= last[1]) return last[0];
  for (let i = 0; i < TORSO_POINTS.length - 1; i++) {
    const [r0, y0] = TORSO_POINTS[i];
    const [r1, y1] = TORSO_POINTS[i + 1];
    if (y >= y0 && y <= y1) return r0 + (r1 - r0) * ((y - y0) / (y1 - y0));
  }
  return last[0];
}

// ---------------------------------------------------------------------------
// palettes
// ---------------------------------------------------------------------------

export const SKIN_TONES = [
  0xf2d2b6, // pale
  0xe4ba94, // light
  0xd2a173, // medium-light
  0xb8845a, // medium
  0x9a6a42, // medium-dark
  0x7a5230, // dark
  0x5a3a20  // very dark
];

export const HAIR_TONES = [
  0x0a0a0a, // black
  0x1a1208, // near-black brown
  0x2a1a10, // dark brown
  0x3a2412, // medium dark brown
  0x5a3a1a, // medium brown
  0x7a5a30  // light brown
];

// Trousers: earthy cloth colours only. NO greys or steel tones (they read as
// metal), no saturated red or blue (they compete with the team colour).
export const PANTS_COLORS = [
  0x5a4630, // brown
  0x6b5a3c, // tan
  0x7a6a52, // khaki
  0x5b3a2a, // red-brown
  0x2f3b2a, // dark green
  0x8a7350, // sand brown
  0x4a3a2a, // dark brown
  0x6a5a2e, // olive brown
  0x3e4a2e, // moss
  0x7b5b3a  // leather brown
];

// Belt, leather shoulder pads.
export const LEATHER_COLORS = [
  0x3a2412,
  0x4a3018,
  0x5a3d20,
  0x2a1a0e,
  0x6a4526
];

// Scarf, sash and mantle: one colour per soldier. Muted and earthy, NO blues
// or reds (team colours are 0x3a6ea5 and 0xa53a3a).
export const CLOTH_COLORS = [
  0xc9b27c, // ochre
  0x8a6a3a, // umber
  0xd8d2c0, // bone
  0x6b7a4a, // olive
  0x8a5a2a, // burnt orange-brown
  0x5a3f5a, // plum
  0xb08a2e, // mustard
  0x2f2f33, // near-black
  0xc2a878, // sand
  0x4a5a3a, // forest
  0xe0d8c0, // cream
  0x4a3f36  // dark umber
];

// Steel shades near the helmet steel so armor and helmet read as one kit.
export const METAL_COLORS = [
  0x8a8a92,
  0x7c7c86,
  0x6e6e78,
  0x969088
];

// ---------------------------------------------------------------------------
// armor tier
// ---------------------------------------------------------------------------

// helmetType -> how much kit the soldier wears. Edit freely.
export const ARMOR_TIER_BY_HELMET = {
  hood: 'cloth',
  roundCap: 'light',
  conicalHelm: 'medium',
  nasalHelm: 'heavy',
  crestedHelm: 'heavy',
  plumedHelm: 'heavy',
  bandedHelm: 'heavy'
};

export function armorTierFor(helmetType) {
  if (!helmetType) return 'cloth';
  return ARMOR_TIER_BY_HELMET[helmetType] || 'light';
}

const MANTLE_CHANCE = { cloth: 0.5, light: 0.4, medium: 0.3, heavy: 0.25 };
// Heavy armor has a breastplate where the sash would go.
const SASH_CHANCE = { cloth: 0.35, light: 0.35, medium: 0.35, heavy: 0 };

// ---------------------------------------------------------------------------
// seeded random
// ---------------------------------------------------------------------------

function hash32(n) {
  n = n >>> 0;
  n ^= n >>> 16;
  n = Math.imul(n, 0x85ebca6b);
  n ^= n >>> 13;
  n = Math.imul(n, 0xc2b2ae35);
  n ^= n >>> 16;
  return n >>> 0;
}

function mulberry32(a) {
  return function () {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeRng(seed) {
  if (seed === undefined || seed === null) return Math.random;
  return mulberry32(hash32((seed ^ 0x68e31da4) >>> 0));
}

function scaleHex(hex, k) {
  return new THREE.Color(hex).multiplyScalar(k).getHex();
}

// Rolls one soldier's look. The order of rng calls is fixed. APPEND only.
export function rollHumanLook(helmetType, seed) {
  const rng = makeRng(seed);
  const pick = (arr) => arr[Math.floor(rng() * arr.length) % arr.length];

  const tier = armorTierFor(helmetType);
  const skin = pick(SKIN_TONES);
  const hair = pick(HAIR_TONES);
  const hairStyle = Math.floor(rng() * 3);
  const pants = pick(PANTS_COLORS);
  const leather = pick(LEATHER_COLORS);
  const cloth = pick(CLOTH_COLORS);
  const metalBase = pick(METAL_COLORS);
  const mantle = rng() < MANTLE_CHANCE[tier];
  const sash = rng() < SASH_CHANCE[tier];

  return {
    tier,
    skin,
    hair,
    hairStyle,
    pants,
    leather,
    cloth,
    // Medium tier is mail, a little darker than plate.
    metal: tier === 'medium' ? scaleHex(metalBase, 0.82) : metalBase,
    mantle,
    sash
  };
}

// ---------------------------------------------------------------------------
// template materials
// ---------------------------------------------------------------------------

// Shared, never-mutated template. userData.tintGroup tells ExtraTints.js that
// SoldierView should HP-tint meshes using it. (Material.clone copies userData,
// so tinted clones keep the flag too.)
export function templateMaterial(hex, doubleSided = false) {
  return cachedMaterial(`human.tpl.${hex}.${doubleSided ? 'd' : 's'}`, () => {
    const m = new THREE.MeshLambertMaterial({
      color: hex,
      side: doubleSided ? THREE.DoubleSide : THREE.FrontSide
    });
    m.userData.tintGroup = true;
    return m;
  });
}

// ---------------------------------------------------------------------------
// outfit geometry (all fitted to the torso above via humanTorsoRadiusAt)
// ---------------------------------------------------------------------------

const NECK_Y = 0.90;

function beltRadius() {
  return humanTorsoRadiusAt(HUMAN_BELT_Y) + 0.010;
}

function beltPiece() {
  const r = beltRadius();
  return {
    geometry: new THREE.CylinderGeometry(r, r, 0.05, 12, 1, true),
    matrix: partMatrix(0, HUMAN_BELT_Y, 0)
  };
}

function buckle() {
  return {
    geometry: new THREE.BoxGeometry(0.05, 0.05, 0.025),
    matrix: partMatrix(0, HUMAN_BELT_Y, beltRadius() + 0.004)
  };
}

// Pants-coloured band covering the trunk from its bottom up to the belt, so
// the lower body is trousers all the way up (shirt tucked in at the belt).
function pantsBandGeometry() {
  const h = HUMAN_BELT_Y - HUMAN_TORSO_BOTTOM_Y;
  const g = new THREE.CylinderGeometry(
    humanTorsoRadiusAt(HUMAN_BELT_Y) + 0.006,
    humanTorsoRadiusAt(HUMAN_TORSO_BOTTOM_Y) + 0.006,
    h, 12, 1, true);
  g.translate(0, HUMAN_TORSO_BOTTOM_Y + h / 2, 0);
  return g;
}

// Horizontal ring around the neck base: scarf (cloth) or gorget (metal).
function collar(radiusOffset, tube) {
  return {
    geometry: new THREE.TorusGeometry(humanTorsoRadiusAt(NECK_Y) + radiusOffset, tube, 6, 12),
    matrix: partMatrix(0, NECK_Y, 0, Math.PI / 2, 0, 0)
  };
}

// A squashed sphere on each shoulder.
function pauldrons(radius, x, y) {
  const g = new THREE.SphereGeometry(radius, 8, 6);
  g.scale(1, 0.72, 1.1);
  return [
    { geometry: g, matrix: partMatrix(-x, y, 0) },
    { geometry: g, matrix: partMatrix(x, y, 0) }
  ];
}

// Front breastplate: a lathe sector hugging the front of the torso, a hair
// proud of it. Covers +-56 degrees, so sides and back stay team colour.
function breastplate() {
  const profile = [0.52, 0.60, 0.67, 0.76, 0.85].map(
    (y) => new THREE.Vector2(humanTorsoRadiusAt(y) + 0.014, y));
  return {
    geometry: new THREE.LatheGeometry(profile, 8, -Math.PI * 0.31, Math.PI * 0.62)
  };
}

// Open cloak panel over the back (-Z), shoulders to mid-back.
function mantleGeometry() {
  const arc = Math.PI * 0.85;
  const g = new THREE.CylinderGeometry(0.158, 0.21, 0.30, 10, 1, true, Math.PI - arc / 2, arc);
  g.translate(0, 0.75, 0);
  return g;
}

// Diagonal chest sash. A ring around the torso, tilted about Z. The x scale
// of 1/cos(tilt) keeps its plan view a true circle after the tilt, so it
// hugs the torso instead of sinking into the sides.
function sashGeometry() {
  const y0 = 0.68;
  const tilt = 0.5;
  const R = humanTorsoRadiusAt(y0) + 0.016;
  const g = new THREE.TorusGeometry(R, 0.02, 5, 14);
  g.rotateX(Math.PI / 2);
  g.scale(1 / Math.cos(tilt), 1, 1);
  g.applyMatrix4(partMatrix(0, y0, 0, 0, 0, tilt));
  return g;
}

function leatherEntries(tier) {
  const e = [beltPiece()];
  if (tier === 'cloth' || tier === 'light') e.push(buckle());
  if (tier === 'light') e.push(...pauldrons(0.065, 0.16, 0.84));
  return e;
}

// Medium and heavy only.
function metalEntries(tier) {
  const e = [buckle(), collar(0.008, 0.028)];
  if (tier === 'medium') {
    e.push(...pauldrons(0.075, 0.165, 0.845));
  } else {
    e.push(breastplate());
    e.push(...pauldrons(0.092, 0.17, 0.85));
  }
  return e;
}

// Scarf for the unarmoured tiers.
function clothEntries(tier) {
  if (tier === 'cloth' || tier === 'light') return [collar(0.004, 0.032)];
  return [];
}

// Adds the outfit meshes to `group` (all noShadow: the torso already casts
// almost the same shadow). Returns the template materials it used.
export function addHumanOutfit(group, look) {
  const tier = look.tier;
  const used = [];

  const add = (geometry, material) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.userData.noShadow = true;
    group.add(mesh);
    if (!used.includes(material)) used.push(material);
  };

  add(cachedGeometry('human.v2.pantsBand', pantsBandGeometry),
    templateMaterial(look.pants));

  add(cachedGeometry(`human.v2.${tier}.leather`, () =>
    mergeGeometries(leatherEntries(tier))), templateMaterial(look.leather));

  if (tier === 'medium' || tier === 'heavy') {
    add(cachedGeometry(`human.v2.${tier}.metal`, () =>
      mergeGeometries(metalEntries(tier))), templateMaterial(look.metal, true));
  }

  const scarf = clothEntries(tier);
  const clothMat = templateMaterial(look.cloth, true);
  if (scarf.length > 0) {
    add(cachedGeometry(`human.v2.${tier}.cloth`, () => mergeGeometries(scarf)), clothMat);
  }

  // Sash and mantle are optional and live in their own shared geometry (merging
  // them in would multiply the number of distinct geometries = draw calls).
  if (look.sash) add(cachedGeometry('human.v2.sash', sashGeometry), clothMat);
  if (look.mantle) add(cachedGeometry('human.v2.mantle', mantleGeometry), clothMat);

  return used;
}