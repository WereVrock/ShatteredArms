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
  goblinBlockyHeadEntries,
  goblinBlockyBandGeometry,
  GOBLIN_BAND_BACK_Z,
  GOBLIN_BLOCKY_EAR_X
} from './BlockyHead.js';
import { pickGoblinBuild, pickGoblinSlaveBuild } from './goblinBodies/index.js';
import { rollGoblinFace, buildGoblinFaceGeometry, faceKeyOf } from './GoblinFace.js';
import { clothMaterial, folds, tatter } from './GoblinCloth.js';
import { buildGoblinClothDetail, buildTeamSash } from './GoblinClothDetail.js';
import { buildNoseGeometry, buildNostrilGeometry, noseFrame } from './GoblinNose.js';
import { buildEarGeometry } from './GoblinEar.js';
import { buildHideGeometry } from './GoblinHide.js';
import { KITS } from './GoblinRags.js';

export const GOBLIN_HEAD_RADIUS = 0.13;
// The tier-1 sphere head is far fatter than the tier-0 faceted block (0.26 vs
// 0.16 wide), so the head visibly ballooned when a goblin dropped to LOD 1.
// Tier 1 is slimmed to a step between the two: [x, y, z] on top of the variant's
// own width / depth. Tier 2+ (stock sphere) is left alone.
export const GOBLIN_T1_SLIM = [0.75, 1, 0.92];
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
  0x5f8a45,
  0x7a8f48, // yellower
  0x5c7c3a, // deeper
  0x6c8a56, // greyer
  0x82923f, // sallow
  0x66803a,
  0x5a8450, // cooler
  0x75854a,
  0x6f8f36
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
    plateColor,
    // Own seed stream (GoblinFace.js), so it never shifts the rolls above.
    face: rollGoblinFace(seed),
    // Own seed stream too: which rag cut he wears and whether a hide hangs on
    // one shoulder (GoblinRags KITS, GoblinHide).
    kit: rollGoblinKit(seed)
  };
}

// Rag kit: its own salt, so adding it never moves an existing roll.
export function rollGoblinKit(seed) {
  const rng = seed === undefined || seed === null
    ? Math.random : makeRng((seed ^ 0x5bd1e995) >>> 0);
  return {
    rags: Math.floor(rng() * KITS.length) % KITS.length,
    hide: rng() < 0.45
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
export function variantParams(i) {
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
function buildHeadGeometry(index, blocky = false, brow = true, slim = null) {
  const p = variantParams(index);
  const sl = slim || [1, 1, 1];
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
    headGeo.scale(p.widthK * sl[0], p.squashY * sl[1], p.depthK * sl[2]);
    entries.push({ geometry: headGeo });
  }

  // Nose: base stays buried in the face; length, thickness, sideways drift
  // and downward tilt vary per variant, so some noses hook and some are
  // snubbed and off-centre.
  entries.push({ geometry: buildNoseGeometry(p, R, blocky, dK * (blocky ? 1 : sl[2])), matrix: noseFrame(p, R) });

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
      side * (blocky ? GOBLIN_BLOCKY_EAR_X * wK : (R - 0.030) * sl[0]), 0.020, -0.010);
    const position = base; // the ear geometry starts at its root
    const quaternion = new THREE.Quaternion().setFromUnitVectors(up, dir);
    entries.push({
      geometry: buildEarGeometry(len, p.earWidth * 0.85, side),
      matrix: poseMatrix(position, quaternion, new THREE.Vector3(1, 1, 1))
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
      ? { geometry: goblinBlockyBandGeometry(0.018, 0.056) }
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
export function addGoblinHead(group, skinMat, look, headY, headZ, { wrap = true, blocky = false, brow = true, slim = !blocky } = {}) {
  const sl = blocky || !slim ? [1, 1, 1] : GOBLIN_T1_SLIM;
  const slimKey = sl[0] === 1 ? '' : '.slim';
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
    : cachedGeometry(`goblin.head.v${look.headVariant}${slimKey}`, () =>
      buildHeadGeometry(look.headVariant, false, true, sl));
  head.add(new THREE.Mesh(geo, skinMat));
  const holeMesh = new THREE.Mesh(
    cachedGeometry(`goblin.nostrils.${blocky ? (brow ? 'b' : 'bh') : 's'}${look.headVariant}${slimKey}`, () => {
      const p = variantParams(look.headVariant);
      return buildNostrilGeometry(p, GOBLIN_HEAD_RADIUS, blocky, blocky && !brow ? 1 : p.depthK * sl[2]);
    }),
    cachedMaterial('goblin.nostrilMat', () => new THREE.MeshLambertMaterial({ color: 0x1c130e })));
  holeMesh.userData.noShadow = true;
  head.add(holeMesh);

  // Face details (eyes at tier 0, mouth, tusks, scar): one vertex-coloured
  // mesh, stretched with the skull like the eyes always were. A sphere head's
  // geometry already carries its own width / depth, so the details follow it.
  const face = look.face;
  if (face) {
    // Under a head band the brows are the band itself: no painted marks over it.
    const marks = brow && !(wrap && look.headWrap);
    const key = faceKeyOf(face, blocky, marks);
    const faceMat = cachedMaterial('goblin.faceMat', () =>
      new THREE.MeshLambertMaterial({ vertexColors: true }));
    const faceMesh = new THREE.Mesh(
      cachedGeometry(`goblin.face.${key}`, () => buildGoblinFaceGeometry(face, blocky, marks)), faceMat);
    faceMesh.userData.noShadow = true;
    faceMesh.scale.set(blocky ? wK : p.widthK * sl[0], 1, blocky ? dK : p.depthK * sl[2]);
    head.add(faceMesh);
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
    wrapMesh.scale.set(wK * sl[0], 1, dK * sl[2]);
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
  const ys = [0.02, 0.045, 0.065, 0.105, 0.143, 0.17, 0.19, 0.215].map((y) => (y / 0.26) * top);
  const pts = ys.map((y) => new THREE.Vector2(profileRadiusAt(profile, y) + pad, y));
  const gap = 0.55;
  const g = new THREE.LatheGeometry(pts, 28, gap, Math.PI * 2 - gap * 2);
  // Cloth, not a shell: folds that deepen toward the hem, a ragged hem line,
  // frayed front edges and grime baked into vertex colours (GoblinCloth.js).
  const yMin = ys[0];
  const yMax = ys[ys.length - 1];
  const p = g.attributes.position;
  const col = new Float32Array(p.count * 3);
  const k = top / 0.26;
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i); let y = p.getY(i); let z = p.getZ(i);
    const phi = Math.atan2(x, z);
    const v = 1 - (y - yMin) / (yMax - yMin);       // 0 shoulders .. 1 hem
    const f = folds(phi * 1.6 + y * 9, 0.4);
    const r = Math.hypot(x, z) * (1 + 0.05 * f * (0.3 + 0.7 * v));
    x = r * Math.sin(phi); z = r * Math.cos(phi);
    const edge = Math.abs(phi) - gap;               // distance from the open front
    if (y <= yMin + 1e-6) y -= 0.032 * k * tatter(phi * 2.4, 1.2);
    else if (edge < 0.25) y -= 0.012 * k * (1 - edge / 0.25) * v;
    p.setXYZ(i, x, y, z);
    let sh = 0.98 - 0.36 * v * v + 0.10 * f * v;
    if (edge < 0.14) sh *= 0.78 + 0.22 * (edge / 0.14);
    sh = Math.max(0.42, Math.min(1, sh));
    col[i * 3] = col[i * 3 + 1] = col[i * 3 + 2] = sh;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.deleteAttribute('uv');
  g.computeVertexNormals();
  return g;
}

// Poncho: a cone of cloth from the neck over the shoulders, with a torn hem
// (the bottom ring's vertices are pushed down by uneven amounts), soft folds,
// and grime toward the hem.
function buildPoncho(profile) {
  const rs = 28;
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
  const h = 0.15 * k;
  const g = new THREE.CylinderGeometry(0.075 * w, 0.138 * w, h, rs, 4, true);
  const pos = g.attributes.position;
  const col = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i); let y = pos.getY(i); let z = pos.getZ(i);
    const v = 0.5 - y / h;                           // 0 neck .. 1 hem
    const phi = Math.atan2(x, z);
    const f = folds(phi * 1.3, 0.2);
    const r = Math.hypot(x, z) * (1 + 0.055 * f * (0.15 + 0.85 * v));
    x = r * Math.sin(phi); z = r * Math.cos(phi);
    // Hangs lower at the front and back, rides up over the shoulders.
    y -= 0.012 * k * Math.cos(phi * 2) * v;
    if (v > 0.999) y -= (0.015 + 0.055 * tatter(phi * 2.1, 0.6)) * k;
    pos.setXYZ(i, x, y, z);
    const sh = Math.max(0.42, Math.min(1, 0.98 - 0.38 * v * v + 0.10 * f * v));
    col[i * 3] = col[i * 3 + 1] = col[i * 3 + 2] = sh;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.deleteAttribute('uv');
  g.translate(0, 0.16 * k, 0);
  g.computeVertexNormals();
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
export function goblinChestRag(look, upperProfile, cachePrefix = 'goblin', teamMat = null) {
  const kind = look.outfit;
  const bare = !kind || kind === 'bare';
  // A hide goes over one shoulder of a bare or strapped goblin (never over a
  // vest, poncho or plate: those already cover the shoulders).
  const hide = !!(look.kit && look.kit.hide) && (bare || kind === 'straps');
  // A bare goblin still wears the team sash; with no sash material it is naked.
  if (bare && !teamMat && !hide) return null;

  const group = new THREE.Group();
  let first = null;
  const addPiece = (geometry, material) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.userData.noShadow = true;
    group.add(mesh);
    if (!first) first = material;
  };

  if (bare) {
    // nothing but the sash below
  } else if (kind === 'vest') {
    addPiece(
      cachedGeometry(`${cachePrefix}.cloth.vest2`, () => buildVest(upperProfile)),
      clothMaterial(look.chestColor));
  } else if (kind === 'poncho') {
    addPiece(
      cachedGeometry(`${cachePrefix}.cloth.poncho2`, () => buildPoncho(upperProfile)),
      clothMaterial(look.chestColor));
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

  // Costume detail (patches, lacing, buckles, rivets). Built once per
  // prefix / outfit / side, shared by every goblin wearing it.
  const dkey = `${cachePrefix}.${kind}.${look.chestSide}`;
  let detail = bare ? {} : _detailCache.get(dkey);
  if (!detail) {
    detail = buildGoblinClothDetail(kind, upperProfile, look.chestSide);
    _detailCache.set(dkey, detail);
  }
  const roleMat = {
    cloth: () => templateMaterial(look.chestColor, true),
    patch: () => templateMaterial(look.wrapColor, true),
    trim: () => templateMaterial(look.strapColor),
    metal: () => templateMaterial(look.plateColor)
  };
  for (const role of Object.keys(roleMat)) {
    if (detail[role]) addPiece(detail[role], roleMat[role]());
  }

  if (hide) {
    const hs = -look.chestSide;       // the shoulder the sash does not cross
    addPiece(
      cachedGeometry(`${cachePrefix}.hide.${hs > 0 ? 'R' : 'L'}`, () => buildHideGeometry(upperProfile, hs)),
      clothMaterial(look.strapColor));
  }

  // Team-colour sash slung across the chest (pure team material, no HP tint,
  // like the waist rags). Its stitched edges are leather.
  if (teamMat) {
    const skey = `${cachePrefix}.teamSash.${look.chestSide}`;
    let sash = _sashCache.get(skey);
    if (!sash) {
      sash = buildTeamSash(upperProfile, look.chestSide);
      _sashCache.set(skey, sash);
    }
    const sm = new THREE.Mesh(sash.sash, teamMat);
    sm.userData.noShadow = true;
    group.add(sm);
    addPiece(sash.edge, templateMaterial(look.strapColor));
  }

  return { mesh: group, template: first };
}

const _sashCache = new Map();
const _detailCache = new Map();