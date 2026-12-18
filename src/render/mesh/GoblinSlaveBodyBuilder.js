// ===== src/render/mesh/GoblinSlaveBodyBuilder.js =====
// Goblin slave: the common goblin frame stripped down to the marks of
// captivity — a heavy iron collar and a single loincloth. No waist wrap,
// no fringe, no helmet, no issued gear beyond the club in hand.
//
// WHY A DEDICATED BUILDER, NOT A FLAG ON GoblinBodyBuilder
// The silhouette difference IS the missing waist wrap and the collar.
// Reusing GoblinBodyBuilder and hide-toggling pieces would leave the
// collar bolted on from outside and every future goblin change silently
// propagating to the slave; a dedicated builder isolates the two so
// either can evolve without disturbing the other. Cache prefixes are
// therefore separate ('goblinSlave.*' rather than 'goblin.*') even
// where the underlying geometry shape is identical.
//
// STRUCTURE (same as GoblinBodyBuilder, minus the waist wrap, plus the
// collar):
//   body-space skin : lower torso; the head is the common goblin's
//                     seeded head (GoblinLook.addGoblinHead, no cloth)
//   upper-torso skin: inside the slouch pivot, merged with the hunch
//   loincloth       : GoblinRags.createLoincloth, shorter scale
//   collar          : dark iron band around the neck (separate mesh)
//   legs            : two-piece pivot rig, same contract as the goblin
//                     builder so SoldierView's walk cycle drives them
//                     without any slave-specific branch.
//
// The collar sits below the head sphere (head bottom lands at ~0.587
// in body space) and outside the upper torso's cross-section at that
// height, so it reads as a band at the base of the neck.
import * as THREE from 'three';
import { cachedGeometry, cachedMaterial } from './MeshCache.js';
import { mergeGeometries, partMatrix } from './MeshMerge.js';
import {
  createRagMaterial,
  createLoincloth
} from './GoblinRags.js';
import { rollGoblinLook, rollGoblinSlaveBuild, goblinSkinColor, addGoblinHead, profileRadiusAt, makeRng } from './GoblinLook.js';
import { GOBLIN_BUILDS } from './goblinBodies/index.js';
import { clothMaterial } from './GoblinCloth.js';
import {
  goblinBuildMetrics,
  goblinLowerProfile,
  goblinUpperProfile,
  TALL_TOP_Y
} from './GoblinBodyBuilder.js';

// --- builds ---------------------------------------------------------------
// A slave is a common goblin, so it wears the same silhouettes as the free
// pack — never the heavy ones (pickGoblinSlaveBuild in goblinBodies/index.js)
// but short, long, bent and wiry all the same. Waist, upper torso, head, legs,
// hump and waist radius come from the build's metrics, exactly as in
// GoblinBodyBuilder, so a runt slave is short everywhere and not just scaled.

// --- rags ------------------------------------------------------------------

// Shorter than the standard goblin's 2.4/1.40/1.50 — reads as bare
// necessity, not as a crafted skirt.
const SLAVE_LOINCLOTH_LENGTH = 1.9;
const SLAVE_LOINCLOTH_ARC    = 1.30;
const SLAVE_LOINCLOTH_FLARE  = 1.35;

// --- lathe / hump ----------------------------------------------------------

const GOBLIN_TORSO_RADIAL_SEGMENTS = 10;
const HUMP_LOCAL_Z = -0.030;

// --- collar ---------------------------------------------------------------
// Heavy iron band at the base of the neck, carried in the slouch pivot's
// frame. Its height is a FRACTION of this build's upper torso (0.73 of the
// stock 0.26-tall one = the old, hand-placed 0.19), so it lands at the base
// of the neck on every silhouette instead of sinking into a runt's chest or
// floating under a lean build's jaw. Radius and thickness follow the torso's
// width and height for the same reason.

const SLAVE_COLLAR_COLOR         = 0x2c2c30;
const SLAVE_COLLAR_LOCAL_K       = 0.73;
const SLAVE_COLLAR_RADIUS        = 0.078;
const SLAVE_COLLAR_HEIGHT_K      = 0.17;

// --- builder ---------------------------------------------------------------

// Per-slave look: the common goblin's skin and head roll (GoblinLook.js, no
// head cloth), plus what captivity left on the body: hump size and the welts
// cut across its torso. APPEND new rolls only.
const SCAR_COLOR = 0x4a2a22;
// Scar shape buckets. Quantised on purpose: the same slave always caches the
// same welts, and the per-build geometry cache stays a small fixed set.
const SCAR_HEIGHTS = [0.15, 0.27, 0.39, 0.51, 0.63, 0.75];
const SCAR_LENGTHS = [0.10, 0.17, 0.24, 0.31];

function rollSlaveMarks(seed) {
  const rng = makeRng(seed === undefined || seed === null ? seed : (seed ^ 0x51a7e5) | 0);
  // The hump roll stays first, so every slave already in the game keeps its
  // back. The scars are appended: 1-4 welts, each with its own height step,
  // 45-degree step around the torso, length step and slant.
  const hump = [0.75, 1, 1, 1.3][Math.floor(rng() * 4)];
  const count = [1, 2, 2, 3, 4][Math.floor(rng() * 5)];
  const scars = [];
  for (let i = 0; i < count; i++) {
    scars.push({
      row: Math.floor(rng() * SCAR_HEIGHTS.length),
      dir: Math.floor(rng() * 8),
      len: Math.floor(rng() * SCAR_LENGTHS.length),
      tilt: Math.floor(rng() * 5) - 2
    });
  }
  return { hump, scars };
}

// seed: soldier id; omit for a random look. blocky: tier 0 faceted head.
export function createGoblinSlaveBody(color, seed, blocky = false) {
  const group = new THREE.Group();
  const look = rollGoblinLook(seed);
  const marks = rollSlaveMarks(seed);
  const buildName = rollGoblinSlaveBuild(seed);
  const m = goblinBuildMetrics(GOBLIN_BUILDS[buildName]);
  const cachePrefix = `goblinSlave.${buildName}`;

  // Per-instance: SoldierView tints this toward black as HP drops.
  const mat = new THREE.MeshLambertMaterial({ color: goblinSkinColor(color, look) });
  // Dirty cloth: a slave's team shows on his collar (createSlaveCollar), not on rags.
  const ragMat = clothMaterial(look.wrapColor);

  // Lower torso first (the instancer's flicker audit uses the first mesh as
  // the body origin), then the head.
  addLowerTorso(group, mat, m, cachePrefix);
  addGoblinHead(group, mat, look, m.headY, m.headZ, { wrap: false, blocky });

  // Only the loincloth. Waist wraps (belt + fringe) are exactly the
  // "issued gear" a slave has been stripped of — the cloth that remains
  // is what could not be taken away.
  group.add(createLoincloth(ragMat, {
    waistY: m.waistY,
    waistRadius: m.waistRadius,
    cachePrefix,
    seed,
    kit: 1,
    lengthScale: SLAVE_LOINCLOTH_LENGTH,
    arcRad:      SLAVE_LOINCLOTH_ARC,
    flare:       SLAVE_LOINCLOTH_FLARE
  }));

  group.add(createSlaveCollar(color, m, cachePrefix));

  const pivot = addUpperTorsoAndHunch(group, mat, m, cachePrefix, marks.hump);
  pivot.add(createScars(marks, m, cachePrefix));
  addGoblinLegs(group, mat, m, cachePrefix);

  group.userData.baseMaterial = mat;
  group.userData.ragMaterial = ragMat;
  // Same contract GoblinBodyBuilder publishes: the build's name travels with
  // the body so baked walk-pose legs are cut for THIS silhouette, and the
  // anchor factors keep a runt slave's club at its own hand height instead of
  // at a tall goblin's.
  group.userData.buildName = buildName;
  group.userData.anchorScaleY = m.topY / TALL_TOP_Y;
  group.userData.anchorScaleX = m.torsoScale;
  return group;
}

// --- lower torso (body-space skin mesh) -----------------------------------

function addLowerTorso(group, mat, m, cachePrefix) {
  const geo = cachedGeometry(`${cachePrefix}.lowerSkinGeo`, () =>
    new THREE.LatheGeometry(goblinLowerProfile(m), GOBLIN_TORSO_RADIAL_SEGMENTS));
  group.add(new THREE.Mesh(geo, mat));
}

// Lash and blade welts. Every scar is a thin strip lying flush on the upper
// torso's OWN profile at its own height and angle, so a slave carries them
// wherever the roll put them — chest, ribs, side, back — and on any build
// they follow that build's skin instead of hovering off it.
function createScars(marks, m, cachePrefix) {
  const key = marks.scars.map((s) => `${s.row}${s.dir}${s.len}${s.tilt}`).join('-');
  const geo = cachedGeometry(`${cachePrefix}.scarGeo.${key}`, () => {
    const profile = goblinUpperProfile(m);
    const entries = marks.scars.map((s) => {
      const y = m.upperHeight * SCAR_HEIGHTS[s.row];
      const r = profileRadiusAt(profile, y);
      const a = s.dir * Math.PI / 4;
      return {
        geometry: new THREE.BoxGeometry(SCAR_LENGTHS[s.len] * m.upperHeight, 0.012, 0.014),
        // Centred on the surface radius: the strip's depth straddles the skin,
        // so half of it is buried and it reads as a cut, not a sticker.
        matrix: partMatrix(Math.sin(a) * r, y, Math.cos(a) * r, 0, a, s.tilt * 0.22)
      };
    });
    return mergeGeometries(entries);
  });
  const mat = cachedMaterial('goblinSlave.scarMat', () =>
    new THREE.MeshLambertMaterial({ color: SCAR_COLOR }));
  const mesh = new THREE.Mesh(geo, mat);
  mesh.userData.noShadow = true;
  return mesh;
}

// --- upper torso + hunch (slouch-pivot-local skin mesh) -------------------

function addUpperTorsoAndHunch(group, mat, m, cachePrefix, hump = 1) {
  const pivot = new THREE.Group();
  pivot.position.set(0, m.waistY, 0);
  pivot.rotation.x = m.slouch;

  const geo = cachedGeometry(`${cachePrefix}.upperSkinGeo.${hump}`, () => {
    const humpGeo = new THREE.SphereGeometry(m.humpRadius * hump, 8, 6);
    humpGeo.scale(1.20, 0.85, 0.95);

    return mergeGeometries([
      {
        geometry: new THREE.LatheGeometry(goblinUpperProfile(m), GOBLIN_TORSO_RADIAL_SEGMENTS)
      },
      {
        geometry: humpGeo,
        matrix: partMatrix(0, m.upperHeight - 0.07, HUMP_LOCAL_Z)
      }
    ]);
  });
  pivot.add(new THREE.Mesh(geo, mat));

  group.add(pivot);
  return pivot;
}

// --- collar (body-space metal mesh) ---------------------------------------

function createSlaveCollar(color, m, cachePrefix) {
  const radius = SLAVE_COLLAR_RADIUS * m.torsoScale;
  const geo = cachedGeometry(`${cachePrefix}.collarGeo`, () =>
    new THREE.CylinderGeometry(
      radius,
      radius,
      m.upperHeight * SLAVE_COLLAR_HEIGHT_K,
      10, 1, true
    ));
  // Team-tinted metal. The raw team colour is blended 30% toward the iron
  // base so the band still reads as beaten metal rather than a pasted-on
  // colour swatch — 70% team / 30% iron sits at the point where "whose
  // collar is this" is instant but the material does not look plastic.
  // Cached per team colour: only two teams in play, so at most two shared
  // materials regardless of unit count. The cache key embeds `color` so each
  // team gets its own material instead of the first team's colour being
  // locked in for everyone.
  const mat = cachedMaterial(`goblinSlave.collarMat.${color}`, () => {
    const collarColor = new THREE.Color(color).lerp(
      new THREE.Color(SLAVE_COLLAR_COLOR), 0.3
    );
    return new THREE.MeshLambertMaterial({
      color: collarColor,
      side: THREE.DoubleSide
    });
  });
  const mesh = new THREE.Mesh(geo, mat);

  // Mount the band in a pivot that reproduces the upper torso's slouch, so it
  // both POSITIONS and TILTS with the neck. The neck is part of the slouched
  // upper torso and sits well forward of body-space z = 0, so a level band at
  // z = 0 would ring empty air behind the throat.
  const pivot = new THREE.Group();
  pivot.position.set(0, m.waistY, 0);
  pivot.rotation.x = m.slouch;
  mesh.position.y = m.upperHeight * SLAVE_COLLAR_LOCAL_K;
  pivot.add(mesh);
  return pivot;
}

// --- legs ------------------------------------------------------------------

function addGoblinLegs(group, mat, m, cachePrefix) {
  const thighGeo = cachedGeometry(`${cachePrefix}.thighGeo`, () =>
    new THREE.CylinderGeometry(m.legRadius, m.legRadius, m.thighLength, 5));
  const shinGeo = cachedGeometry(`${cachePrefix}.shinGeo`, () =>
    new THREE.CylinderGeometry(m.legRadius, m.legRadius, m.shinLength, 5));

  const left = buildGoblinLeg(mat, thighGeo, shinGeo, -m.hipSpacing, m);
  group.add(left.hip);

  const right = buildGoblinLeg(mat, thighGeo, shinGeo, m.hipSpacing, m);
  group.add(right.hip);

  group.userData.legLeftPivot  = left.hip;
  group.userData.legRightPivot = right.hip;
  group.userData.legLeftKnee   = left.knee;
  group.userData.legRightKnee  = right.knee;
}

function buildGoblinLeg(mat, thighGeo, shinGeo, x, m) {
  const hip = new THREE.Group();
  hip.position.set(x, m.hipY, 0);

  const thigh = new THREE.Mesh(thighGeo, mat);
  thigh.position.y = -m.thighLength / 2;
  thigh.userData.noShadow = true;
  hip.add(thigh);

  const knee = new THREE.Group();
  knee.position.y = -m.thighLength;
  hip.add(knee);

  const shin = new THREE.Mesh(shinGeo, mat);
  shin.position.y = -m.shinLength / 2;
  shin.userData.noShadow = true;
  knee.add(shin);

  return { hip, knee };
}