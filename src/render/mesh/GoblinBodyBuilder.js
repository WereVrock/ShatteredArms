// ===== src/render/mesh/GoblinBodyBuilder.js =====
// Goblin body: a slender, forward-slouched torso built as TWO separate
// lathes meeting at a waist pivot, an oversized round head thrust forward
// of the shoulders, a long droopy nose, and two long blade-like ears
// angled down and back. Built from primitives with no external assets.
//
// POSTURE: a slouch is a bend at the WAIST. The pelvis and belly stay over
// the feet (lower lathe, vertical); the chest folds forward (upper lathe,
// parented to a pivot at the waist, tilted by GOBLIN_SLOUCH_RAD) with a
// small hump. The legs stay neutral because the walk cycle drives them.
//
// PER-GOBLIN LOOK (see GoblinLook.js)
// Skin shade, head shape (ears, nose, size, tilt) and a few dirty rags are
// rolled per goblin from a seed. The team colour stays on the waist rags
// and loincloth (the body is mostly race green, so the cloth is where team
// identity survives). The head is its own mesh (shared head-variant
// geometry) under a Group carrying the per-goblin size/tilt; it uses the
// same skin material as the body, so SoldierView tints them together.
//
// HELMETS: goblins do NOT wear helmets (see the note in UnitTypes.js).
//
// Geometries are cached (see MeshCache.js). The body material stays
// per-instance because SoldierView tints it toward black as HP drops.
import * as THREE from 'three';
import { cachedGeometry } from './MeshCache.js';
import { mergeGeometries, partMatrix } from './MeshMerge.js';
import {
  createRagMaterial,
  createWaistRags,
  createLoincloth
} from './GoblinRags.js';
import {
  GOBLIN_HEAD_RADIUS,
  rollGoblinLook,
  goblinSkinColor,
  addGoblinHead,
  goblinChestRag
} from './GoblinLook.js';

// --- leg proportions -------------------------------------------------------

const GOBLIN_LEG_HIP_Y       = 0.21;
const GOBLIN_LEG_HIP_SPACING = 0.06;
const GOBLIN_LEG_RADIUS      = 0.022;
const GOBLIN_THIGH_LENGTH    = 0.105;
const GOBLIN_SHIN_LENGTH     = 0.105;

// --- torso geometry --------------------------------------------------------

const GOBLIN_PELVIS_HALF_HEIGHT = 0.04;
const GOBLIN_TORSO_BOTTOM_Y = GOBLIN_LEG_HIP_Y - GOBLIN_PELVIS_HALF_HEIGHT;  // 0.17

const GOBLIN_WAIST_Y      = 0.40;
const GOBLIN_LOWER_TOP_Y  = 0.42;
const GOBLIN_TORSO_TOP_Y  = 0.66;  // UNTILTED top of the upper torso

const GOBLIN_SLOUCH_RAD = 0.40;

const GOBLIN_UPPER_HEIGHT = GOBLIN_TORSO_TOP_Y - GOBLIN_WAIST_Y;  // 0.26
const GOBLIN_TOP_Y = GOBLIN_WAIST_Y + GOBLIN_UPPER_HEIGHT * Math.cos(GOBLIN_SLOUCH_RAD);
const GOBLIN_TOP_Z = GOBLIN_UPPER_HEIGHT * Math.sin(GOBLIN_SLOUCH_RAD);

// --- head position (shape and variation live in GoblinLook.js) --------------

const GOBLIN_HEAD_FORWARD_EXTRA = 0.025;
const GOBLIN_HEAD_Y = GOBLIN_TOP_Y + GOBLIN_HEAD_RADIUS * 0.60;
const GOBLIN_HEAD_Z = GOBLIN_TOP_Z + GOBLIN_HEAD_FORWARD_EXTRA;

// --- rags ------------------------------------------------------------------

const GOBLIN_WAIST_RADIUS = 0.093;

const GOBLIN_LOINCLOTH_LENGTH = 2.4;
const GOBLIN_LOINCLOTH_ARC    = 1.40;
const GOBLIN_LOINCLOTH_FLARE  = 1.50;

// --- lathe profiles --------------------------------------------------------

const GOBLIN_TORSO_RADIAL_SEGMENTS = 10;

const GOBLIN_LOWER_PROFILE = [
  new THREE.Vector2(0.000, GOBLIN_TORSO_BOTTOM_Y),
  new THREE.Vector2(0.100, GOBLIN_TORSO_BOTTOM_Y),
  new THREE.Vector2(0.110, GOBLIN_TORSO_BOTTOM_Y + 0.10),
  new THREE.Vector2(0.100, GOBLIN_TORSO_BOTTOM_Y + 0.18),
  new THREE.Vector2(0.090, GOBLIN_LOWER_TOP_Y),
  new THREE.Vector2(0.000, GOBLIN_LOWER_TOP_Y)
];

const GOBLIN_UPPER_PROFILE = [
  new THREE.Vector2(0.000, 0),
  new THREE.Vector2(0.100, 0),
  new THREE.Vector2(0.092, GOBLIN_UPPER_HEIGHT * 0.25),
  new THREE.Vector2(0.080, GOBLIN_UPPER_HEIGHT * 0.55),
  new THREE.Vector2(0.063, GOBLIN_UPPER_HEIGHT * 0.85),
  new THREE.Vector2(0.050, GOBLIN_UPPER_HEIGHT),
  new THREE.Vector2(0.000, GOBLIN_UPPER_HEIGHT)
];

const HUMP_RADIUS = 0.055;
const HUMP_LOCAL_Y = GOBLIN_UPPER_HEIGHT - 0.07;
const HUMP_LOCAL_Z = -0.030;

// --- builder ---------------------------------------------------------------

// seed: any integer (SoldierView passes soldier.id). Omit for a random look.
// blocky: tier 0 faceted head (see BlockyHead.js).
export function createGoblinBody(color, seed, blocky = false) {
  const look = rollGoblinLook(seed);
  const group = new THREE.Group();

  // Per-instance: SoldierView tints this toward black as HP drops.
  const mat = new THREE.MeshLambertMaterial({ color: goblinSkinColor(color, look) });

  // Waist rags and loincloth keep the pure team colour.
  const ragMat = createRagMaterial(color);

  // Lower torso FIRST (the instancer's flicker audit uses the first emitted
  // mesh as the body origin), then the head group.
  addLowerTorso(group, mat);
  const headResult = addGoblinHead(
    group, mat, look, GOBLIN_HEAD_Y, GOBLIN_HEAD_Z, { wrap: true, blocky });
  const extraTemplates = [...headResult.templates];

  group.add(createWaistRags(ragMat, {
    waistY: GOBLIN_WAIST_Y,
    waistRadius: GOBLIN_WAIST_RADIUS,
    cachePrefix: 'goblin'
  }));

  group.add(createLoincloth(ragMat, {
    waistY: GOBLIN_WAIST_Y,
    waistRadius: GOBLIN_WAIST_RADIUS,
    cachePrefix: 'goblin',
    lengthScale: GOBLIN_LOINCLOTH_LENGTH,
    arcRad:      GOBLIN_LOINCLOTH_ARC,
    flare:       GOBLIN_LOINCLOTH_FLARE
  }));

  // Upper torso + hunch inside the slouch pivot, plus an optional rag over
  // one side of the chest (pivot-local space, follows the slouch).
  const pivot = addUpperTorsoAndHunch(group, mat);
  const chest = goblinChestRag(look, GOBLIN_UPPER_PROFILE);
  if (chest) {
    pivot.add(chest.mesh);
    extraTemplates.push(chest.template);
  }

  addGoblinLegs(group, mat);

  group.userData.baseMaterial = mat;
  group.userData.ragMaterial = ragMat;
  // Shared rag templates SoldierView HP-tints (see _extraTints).
  group.userData.tintTemplates = extraTemplates;
  return group;
}

// --- lower torso (body-space skin mesh) ------------------------------------

function addLowerTorso(group, mat) {
  const geo = cachedGeometry('goblin.lowerSkinGeo', () =>
    new THREE.LatheGeometry(GOBLIN_LOWER_PROFILE, GOBLIN_TORSO_RADIAL_SEGMENTS));
  group.add(new THREE.Mesh(geo, mat));
}

// --- upper torso + hunch (slouch-pivot-local skin mesh) --------------------

function addUpperTorsoAndHunch(group, mat) {
  const pivot = new THREE.Group();
  pivot.position.set(0, GOBLIN_WAIST_Y, 0);
  pivot.rotation.x = GOBLIN_SLOUCH_RAD;

  const geo = cachedGeometry('goblin.upperSkinGeo', () => {
    const humpGeo = new THREE.SphereGeometry(HUMP_RADIUS, 8, 6);
    humpGeo.scale(1.20, 0.85, 0.95);

    return mergeGeometries([
      {
        geometry: new THREE.LatheGeometry(GOBLIN_UPPER_PROFILE, GOBLIN_TORSO_RADIAL_SEGMENTS)
      },
      {
        geometry: humpGeo,
        matrix: partMatrix(0, HUMP_LOCAL_Y, HUMP_LOCAL_Z)
      }
    ]);
  });
  pivot.add(new THREE.Mesh(geo, mat));

  group.add(pivot);
  return pivot;
}

// --- legs ------------------------------------------------------------------

function addGoblinLegs(group, mat) {
  const thighGeo = cachedGeometry('goblin.thighGeo', () =>
    new THREE.CylinderGeometry(GOBLIN_LEG_RADIUS, GOBLIN_LEG_RADIUS, GOBLIN_THIGH_LENGTH, 5));
  const shinGeo = cachedGeometry('goblin.shinGeo', () =>
    new THREE.CylinderGeometry(GOBLIN_LEG_RADIUS, GOBLIN_LEG_RADIUS, GOBLIN_SHIN_LENGTH, 5));

  const left = buildGoblinLeg(mat, thighGeo, shinGeo, -GOBLIN_LEG_HIP_SPACING);
  group.add(left.hip);

  const right = buildGoblinLeg(mat, thighGeo, shinGeo, GOBLIN_LEG_HIP_SPACING);
  group.add(right.hip);

  group.userData.legLeftPivot  = left.hip;
  group.userData.legRightPivot = right.hip;
  group.userData.legLeftKnee   = left.knee;
  group.userData.legRightKnee  = right.knee;
}

function buildGoblinLeg(mat, thighGeo, shinGeo, x) {
  const hip = new THREE.Group();
  hip.position.set(x, GOBLIN_LEG_HIP_Y, 0);

  const thigh = new THREE.Mesh(thighGeo, mat);
  thigh.position.y = -GOBLIN_THIGH_LENGTH / 2;
  thigh.userData.noShadow = true;
  hip.add(thigh);

  const knee = new THREE.Group();
  knee.position.y = -GOBLIN_THIGH_LENGTH;
  hip.add(knee);

  const shin = new THREE.Mesh(shinGeo, mat);
  shin.position.y = -GOBLIN_SHIN_LENGTH / 2;
  shin.userData.noShadow = true;
  knee.add(shin);

  return { hip, knee };
}