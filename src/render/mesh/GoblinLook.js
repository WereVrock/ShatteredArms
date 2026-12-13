// ===== src/render/mesh/GoblinLook.js =====
// Per-goblin "look" for common and elite goblins (NOT slaves): a slightly
// different green skin, a slightly different head (size, tilt, ears, nose) and
// a clothing/armor outfit. The team colour stays on the waist rags and
// loincloth (GoblinRags), which this file does not touch.
//
// OUTFITS (goblins are half wild, so it is all rags and straps)
//   vest     open-front ragged cloth vest
//   poncho   cloth draped over the shoulders, torn hem
//   straps   two leather straps crossed over the chest
//   armored  crossed straps + a round scrap-metal chest plate + one shoulder pad
//   bare     nothing
//
// DETERMINISM: rollGoblinLook(seed) is deterministic. APPEND new rolls only.
//
// PERFORMANCE: every geometry here is cached and shared; per-goblin variation
// is colour (per instance) plus transforms. Template materials carry
// userData.tintGroup so SoldierView HP-tints them through ExtraTints.js.
import * as THREE from 'three';
import { cachedGeometry, cachedMaterial } from './MeshCache.js';
import { mergeGeometries, partMatrix, poseMatrix } from './MeshMerge.js';
import { templateMaterial, LEATHER_COLORS } from './HumanLook.js';
import {
  flat,
  goblinBlockyHeadEntries,
  goblinEyesGeometry,
  goblinBlockyBandGeometry,
  GOBLIN_BAND_BACK_Z,
  GOBLIN_BLOCKY_EAR_X
} from './BlockyHead.js';
import { pickGoblinBuild, pickGoblinSlaveBuild } from './goblinBodies/index.js';

export const GOBLIN_HEAD_RADIUS = 0.13;
export const GOBLIN_HEAD_VARIANTS = 12;

const EAR_LENGTH = 0.17;
const NOSE_LENGTH = 0.20;
const NOSE_RADIUS = 0.042;
const SKIN_TINT = 0.55;

// Slightly different greens; all close to the old 0x6a8a3a.
export const GOBLIN_GREENS = [
  0x6a8a3a,
  0x628236,
  0x73903f,
  0x6a8442,
  0x788a3a,
  0x5f8a45
];

// Dirty, faded cloth colours. No blues or reds (team colours).
export const GOBLIN_RAG_COLORS = [
  0x6b5a3c, // dirty tan
  0x4a3f36, // dark umber
  0x7a6a52, // khaki
  0x5a4630, // brown
  0x8a7a5a, // faded ochre
  0x4a5238, // moss
  0x3f3a33, // soot
  0x6a4a3a, // rust brown
  0x8a8478, // bleached grey
  0x5a3f2a, // leather brown
  0x7a5a2a  // dull mustard
];

// Scrap metal: dull, rusty.
export const GOBLIN_METAL_COLORS = [
  0x6a6a62,
  0x55554f,
  0x7a7360,
  0x4a4a46,
  0x70604a
];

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

export function makeRng(seed) {
  if (seed === undefined || seed === null) return Math.random;
  return mulberry32(hash32((seed ^ 0x2f6e2b1d) >>> 0));
}

// ---------------------------------------------------------------------------
// look roll
// ---------------------------------------------------------------------------

export function rollGoblinLook(seed) {
  const rng = makeRng(seed);
  const pick = (arr) => arr[Math.floor(rng() * arr.length) % arr.length];
  const span = (lo, hi) => lo + rng() * (hi - lo);

  const skinGreen = pick(GOBLIN_GREENS);
  const headVariant = Math.floor(rng() * GOBLIN_HEAD_VARIANTS) % GOBLIN_HEAD_VARIANTS;
  // Deliberately small: individual, not a different species.
  const headScale = span(0.94, 1.08);
  const headPitch = span(-0.06, 0.06);
  const headYaw = span(-0.07, 0.07);
  const headRoll = span(-0.04, 0.04);
  const chestColor = pick(GOBLIN_RAG_COLORS);
  const wrapColor = pick(GOBLIN_RAG_COLORS);
  rng(); // formerly the "has chest rag" roll; kept so earlier rolls stay stable
  const chestSide = rng() < 0.5 ? 1 : -1;
  const headWrap = rng() < 0.40;

  // Appended rolls.
  const outfitRoll = rng();
  const strapColor = pick(LEATHER_COLORS);
  const plateColor = pick(GOBLIN_METAL_COLORS);
  const outfit = outfitRoll < 0.26 ? 'vest'
    : outfitRoll < 0.48 ? 'poncho'
      : outfitRoll < 0.72 ? 'straps'
        : outfitRoll < 0.88 ? 'armored'
          : 'bare';

  return {
    skinGreen,
    headVariant,
    headScale,
    headPitch,
    headYaw,
    headRoll,
    chestColor,
    wrapColor,
    chestSide,
    headWrap,
    outfit,
    strapColor,
    plateColor
  };
}

// Same blend the goblin always used: team colour toward race green.
export function goblinSkinColor(teamColor, look) {
  return new THREE.Color(teamColor).lerp(new THREE.Color(look.skinGreen), SKIN_TINT);
}

// Body build: which silhouette this goblin gets (see goblinBodies/). A
// SEPARATE roll with its own salt, on purpose — appending to rollGoblinLook's
// stream would shift every later roll and change the head and kit of every
// goblin already in the game.
//
// The mix comes from the per-build weights in goblinBodies/index.js: the
// stock tall build stays the most common, so a unit still reads as one pack
// with a few odd bodies in it.
export function rollGoblinBuild(seed) {
  if (seed === undefined || seed === null) return pickGoblinBuild(Math.random());
  const rng = makeRng((seed ^ 0x9e3779b9) >>> 0);
  return pickGoblinBuild(rng());
}

// Slave build: same idea, its own salt and its own picker (the heavy builds
// are left out there). A separate stream keeps freed slaves from lining up
// with the free goblins' silhouettes on the same soldier id.
export function rollGoblinSlaveBuild(seed) {
  if (seed === undefined || seed === null) return pickGoblinSlaveBuild(Math.random());
  const rng = makeRng((seed ^ 0x73b1c4d5) >>> 0);
  return pickGoblinSlaveBuild(rng());
}

// ---------------------------------------------------------------------------
// head variants (geometry is in HEAD-LOCAL space: origin = head centre)
// ---------------------------------------------------------------------------

// One seed per variant index, so the faces are a fixed cast and every goblin
// wearing variant i looks like that individual: long-jawed, round, wide,
// squashed, snub-nosed. The existing rolls keep their order (squashY first)
// and the new ones are appended, so nothing else in the look roll shifts.
function variantParams(i) {
  const r = mulberry32(hash32((0x51ed270b + i * 0x9e3779b1) >>> 0));
  const span = (lo, hi) => lo + r() * (hi - lo);
  const squashY = span(0.86, 0.97);
  const earLen = span(0.82, 1.30);
  const earAsym = span(0.90, 1.12);
  const earSplay = span(-0.10, 0.16);
  const earDrop = span(-0.10, 0.10);
  const noseLen = NOSE_LENGTH * span(0.78, 1.28);
  const noseRad = NOSE_RADIUS * span(0.86, 1.18);
  const noseTilt = span(0.28, 0.66);
  return {
    squashY,
    earLen,
    earAsym,
    earSplay,
    earDrop,
    noseLen,
    noseRad,
    noseTilt,
    // Appended: skull width/depth, ear thickness and a crooked nose.
    widthK: span(0.90, 1.12),
    depthK: span(0.92, 1.10),
    earWidth: span(0.026, 0.044),
    noseX: span(-0.018, 0.018)
  };
}

// blocky: tier 0 head, a faceted squarish block with a brow ridge and
// four-sided, flat-shaded nose and ears (BlockyHead.js).
function buildHeadGeometry(index, blocky = false, brow = true) {
  const p = variantParams(index);
  const R = GOBLIN_HEAD_RADIUS;
  const entries = [];

  // A helm dome is fitted to the stock blocky skull, so a helmeted blocky
  // head (brow off) keeps the stock width and depth; only a bare one carries
  // the variant's own. The eyes and the head cloth stretch with it — see
  // addGoblinHead — otherwise they would sink into a wider face.
  const wK = blocky && !brow ? 1 : p.widthK;
  const dK = blocky && !brow ? 1 : p.depthK;

  if (blocky) {
    entries.push(...goblinBlockyHeadEntries(p.squashY, brow, wK, dK));
  } else {
    // Width and depth as well as the vertical squash: a narrow long face and
    // a wide flat one are two different goblins, not one at two sizes.
    const headGeo = new THREE.SphereGeometry(R, 10, 8);
    headGeo.scale(p.widthK, p.squashY, p.depthK);
    entries.push({ geometry: headGeo });
  }

  // Nose: base stays buried in the face; length, thickness, sideways drift
  // and downward tilt vary per variant, so some noses hook and some are
  // snubbed and off-centre.
  const t = p.noseTilt;
  const noseDir = new THREE.Vector3(0, -Math.sin(t), Math.cos(t));
  const noseBase = new THREE.Vector3(p.noseX, 0.0285, R - 0.11);
  const noseCenter = noseBase.clone().addScaledVector(noseDir, p.noseLen / 2);
  entries.push({
    geometry: blocky
      ? flat(new THREE.ConeGeometry(p.noseRad, p.noseLen, 4))
      : new THREE.ConeGeometry(p.noseRad, p.noseLen, 6),
    matrix: partMatrix(noseCenter.x, noseCenter.y, noseCenter.z, Math.PI / 2 + t, 0, 0)
  });

  // Ears: thin blades angled down and back; length, thickness and splay vary.
  const up = new THREE.Vector3(0, 1, 0);
  for (const side of [-1, 1]) {
    const len = EAR_LENGTH * p.earLen * (side > 0 ? p.earAsym : 1);
    const dir = new THREE.Vector3(
      side * (0.30 + p.earSplay), -0.50 + p.earDrop, -0.80
    ).normalize();
    // Ear roots ride the side faces: the blocky head's are at a fixed x, the
    // sphere's at its own radius.
    const base = new THREE.Vector3(
      side * (blocky ? GOBLIN_BLOCKY_EAR_X * wK : R - 0.030), 0.020, -0.010);
    const position = base.clone().addScaledVector(dir, len / 2);
    const quaternion = new THREE.Quaternion().setFromUnitVectors(up, dir);
    entries.push({
      geometry: blocky
        ? flat(new THREE.ConeGeometry(p.earWidth, len, 4))
        : new THREE.ConeGeometry(p.earWidth, len, 4),
      matrix: poseMatrix(position, quaternion, new THREE.Vector3(0.22, 1, 1))
    });
  }

  return mergeGeometries(entries);
}

// Head cloth: a band round the forehead, a knot at the back and two cloth
// tails (tapered flat triangles), head-local space.
function buildHeadWrapGeometry(blocky = false) {
  // Tier 0: the band is a faceted tube following the slender head block.
  const R = blocky ? -GOBLIN_BAND_BACK_Z : GOBLIN_HEAD_RADIUS;
  const tail = (len, w) => {
    const s = new THREE.Shape();
    s.moveTo(-w / 2, 0);
    s.lineTo(w / 2, 0);
    s.lineTo(w * 0.25, -len);
    s.lineTo(-w * 0.35, -len * 0.75);
    s.closePath();
    return new THREE.ShapeGeometry(s);
  };
  return mergeGeometries([
    blocky
      ? { geometry: goblinBlockyBandGeometry(0.028, 0.056) }
      : {
        geometry: new THREE.TorusGeometry(R * 0.96, 0.014, 5, 14),
        matrix: partMatrix(0, 0.042, 0, Math.PI / 2 - 0.10, 0, 0)
      },
    {
      geometry: new THREE.SphereGeometry(0.02, 6, 5),
      matrix: partMatrix(0, 0.034, -R * 0.97)
    },
    {
      geometry: tail(0.15, 0.04),
      matrix: partMatrix(0.022, 0.03, -R * 0.96, 0.25, 0, 0.14)
    },
    {
      geometry: tail(0.11, 0.035),
      matrix: partMatrix(-0.024, 0.03, -R * 0.96, 0.18, 0, -0.16)
    }
  ]);
}

// Adds the goblin head to `group`: a Group at the head position carrying the
// per-goblin size and tilt, with the shared head-variant mesh (skin material)
// and, optionally, a head cloth. Returns { head, templates }.
//
// Add the body's lower torso BEFORE calling this: the instancer's flicker
// audit treats the first emitted mesh as the body origin.
// brow: tier 0 brow ridge; off under a helm dome (it would poke through it).
export function addGoblinHead(group, skinMat, look, headY, headZ, { wrap = true, blocky = false, brow = true } = {}) {
  const head = new THREE.Group();
  head.position.set(0, headY, headZ);
  head.rotation.set(look.headPitch, look.headYaw, look.headRoll);
  head.scale.setScalar(look.headScale);
  head.userData.goreHead = true;
  // The neck stump sits on top of the slouched torso, just under the head.
  group.userData.goreNeck = {
    y: headY - GOBLIN_HEAD_RADIUS * 0.6, z: headZ - 0.025,
    headY: headY - GOBLIN_HEAD_RADIUS * 0.8, headZ, r: 0.052, tilt: 0.4
  };
  group.add(head);

  // The blocky skull widens with its variant (buildHeadGeometry), so the eyes
  // and the head cloth are stretched by the same factors: they are shared,
  // cached geometries, and only the transform is per goblin. A helmeted head
  // (brow off) keeps the stock skull, so 1 / 1 leaves it alone.
  const p = variantParams(look.headVariant);
  const wK = blocky && brow ? p.widthK : 1;
  const dK = blocky && brow ? p.depthK : 1;

  const geo = blocky
    ? cachedGeometry(`goblin.head.blocky.${brow ? '' : 'nobrow.'}v${look.headVariant}`, () =>
      buildHeadGeometry(look.headVariant, true, brow))
    : cachedGeometry(`goblin.head.v${look.headVariant}`, () =>
      buildHeadGeometry(look.headVariant));
  head.add(new THREE.Mesh(geo, skinMat));

  if (blocky) {
    const eyeMat = cachedMaterial('goblin.eyeMat.blocky', () =>
      new THREE.MeshLambertMaterial({ color: 0xd8c63a }));
    const eyes = new THREE.Mesh(
      cachedGeometry('goblin.eyesGeo.blocky', goblinEyesGeometry), eyeMat);
    eyes.userData.noShadow = true;
    eyes.scale.set(wK, 1, dK);
    head.add(eyes);
  }

  const templates = [];
  if (wrap && look.headWrap) {
    const wrapMat = templateMaterial(look.wrapColor, true);
    const wrapMesh = new THREE.Mesh(
      blocky
        ? cachedGeometry('goblin.headWrapGeo.blocky', () => buildHeadWrapGeometry(true))
        : cachedGeometry('goblin.headWrapGeo.v2', buildHeadWrapGeometry),
      wrapMat);
    wrapMesh.userData.noShadow = true;
    wrapMesh.scale.set(wK, 1, dK);
    head.add(wrapMesh);
    templates.push(wrapMat);
  }
  return { head, templates };
}

// ---------------------------------------------------------------------------
// chest clothing / straps (pivot-local space: the slouch pivot of the upper
// torso, origin at the waist, +Y up the torso axis, +Z forward)
// ---------------------------------------------------------------------------

// Radius of a lathe profile at height y (linear interpolation).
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

// Open-front vest: a lathe shell a little outside the torso with a gap at the
// front. Sits above the belt, so the team-colour waist rags stay visible.
// The heights below are the stock goblin's, written as fractions of its upper
// torso: a shorter build then gets a shorter vest instead of one whose top
// ring sits past the shoulders, where profileRadiusAt returns 0 and the lathe
// closes to a point.
function buildVest(profile) {
  const pad = 0.018;
  const top = profile[profile.length - 1].y;
  const ys = [0.02, 0.065, 0.143, 0.19, 0.215].map((y) => (y / 0.26) * top);
  const pts = ys.map((y) => new THREE.Vector2(profileRadiusAt(profile, y) + pad, y));
  const gap = 0.55;
  return new THREE.LatheGeometry(pts, 10, gap, Math.PI * 2 - gap * 2);
}

// Poncho: a cone of cloth from the neck over the shoulders, with a torn hem
// (the bottom ring's vertices are pushed down by uneven amounts).
function buildPoncho(profile) {
  const rs = 10;
  // Vertical scale from the upper torso's length, radial from its width, so
  // the hem lands on the shoulders of a short build instead of hanging in
  // mid-air (and does not sink into a wide one). Both are 1 on the stock
  // build, whose numbers these were.
  const top = profile[profile.length - 1].y;
  const k = top / 0.26;
  // The profile ends at a zero-radius apex, so the width has to come from its
  // widest ring (0.100 on the stock build). Reading the last entry gave 0 and
  // collapsed the poncho to a line on every build.
  let widest = 0;
  for (const p of profile) if (p.x > widest) widest = p.x;
  const w = widest / 0.100;
  const g = new THREE.CylinderGeometry(0.075 * w, 0.138 * w, 0.15 * k, rs, 1, true);
  const teeth = [0.000, 0.035, 0.012, 0.045, 0.005, 0.030, 0.040, 0.008, 0.028, 0.015];
  const pos = g.attributes.position;
  const bottomStart = rs + 1; // row 0 is the top ring, row 1 the bottom ring
  for (let x = 0; x <= rs; x++) {
    const i = bottomStart + x;
    pos.setY(i, pos.getY(i) - teeth[x % rs] * k);
  }
  pos.needsUpdate = true;
  g.translate(0, 0.16 * k, 0);
  return g;
}

// One strap: a ring round the torso, tilted so it runs diagonally across the
// chest. The x scale of 1/cos(tilt) keeps the plan view circular after the
// tilt, so the strap hugs the torso instead of sinking into its sides.
function strapRing(profile, tilt) {
  // Strap heights are the stock build's, written as a fraction of its upper
  // torso, so a short build wears them across the chest instead of around
  // the neck.
  const top = profile[profile.length - 1].y;
  const y0 = (0.125 / 0.26) * top;
  const R = profileRadiusAt(profile, y0) + 0.011;
  const g = new THREE.TorusGeometry(R, 0.0085, 5, 14);
  g.rotateX(Math.PI / 2);
  g.scale(1 / Math.cos(Math.abs(tilt)), 1, 1);
  g.applyMatrix4(partMatrix(0, y0, 0, 0, 0, tilt));
  return g;
}

function buildStraps(profile) {
  return mergeGeometries([
    { geometry: strapRing(profile, 0.45) },
    { geometry: strapRing(profile, -0.45) }
  ]);
}

// Scrap-metal armor: a round plate where the straps cross, and one shoulder
// pad.
function buildPlates(profile, side) {
  const top = profile[profile.length - 1].y;
  const y0 = (0.125 / 0.26) * top;
  const chestR = profileRadiusAt(profile, y0);
  const R = chestR + 0.011;
  const disc = new THREE.CylinderGeometry(0.036, 0.036, 0.012, 8);
  disc.rotateX(Math.PI / 2); // axis along +Z
  const pad = new THREE.SphereGeometry(0.05, 8, 6);
  pad.scale(1, 0.7, 1.1);
  // The pad rides the shoulder: its height follows the torso's own length and
  // its offset the chest radius, so a short or narrow build no longer wears
  // it in mid-air. On the stock build both factors are 1.
  return mergeGeometries([
    { geometry: disc, matrix: partMatrix(0, y0, R + 0.004) },
    { geometry: pad, matrix: partMatrix(side * chestR * 0.9, (0.205 / 0.26) * top, 0) }
  ]);
}

// Returns { mesh, template } or null when this goblin goes bare. `mesh` is a
// Group to add to the slouch pivot; the HP tint finds its materials through
// userData.tintGroup, so nothing else needs to be registered.
export function goblinChestRag(look, upperProfile, cachePrefix = 'goblin') {
  const kind = look.outfit;
  if (!kind || kind === 'bare') return null;

  const group = new THREE.Group();
  let first = null;
  const addPiece = (geometry, material) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.userData.noShadow = true;
    group.add(mesh);
    if (!first) first = material;
  };

  if (kind === 'vest') {
    addPiece(
      cachedGeometry(`${cachePrefix}.cloth.vest`, () => buildVest(upperProfile)),
      templateMaterial(look.chestColor, true));
  } else if (kind === 'poncho') {
    addPiece(
      cachedGeometry(`${cachePrefix}.cloth.poncho`, () => buildPoncho(upperProfile)),
      templateMaterial(look.chestColor, true));
  } else {
    addPiece(
      cachedGeometry(`${cachePrefix}.straps`, () => buildStraps(upperProfile)),
      templateMaterial(look.strapColor));
    if (kind === 'armored') {
      const side = look.chestSide;
      addPiece(
        cachedGeometry(`${cachePrefix}.plates.${side > 0 ? 'R' : 'L'}`, () =>
          buildPlates(upperProfile, side)),
        templateMaterial(look.plateColor));
    }
  }

  return { mesh: group, template: first };
}