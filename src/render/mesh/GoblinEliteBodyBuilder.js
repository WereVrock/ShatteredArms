// ===== src/render/mesh/GoblinEliteBodyBuilder.js =====
// Elite goblin body: same goblin proportions, posture, and race silhouette as
// GoblinBodyBuilder, marked as elite by BLACK kit with accent trim. Each elite
// rolls its own kit from the soldier id (see GoblinEliteLook.js):
//
//   - black t-shirt following the body's hunch, plus a belt with a buckle
//   - one of five helms (GoblinEliteHead.js), optional bone tusks
//   - optional pauldrons / bandolier / breastplate / spiked collar
//     (GoblinEliteGear.js)
//   - slightly broader chest and darker skin, varied per goblin
//
// The waist rags and loincloth keep the pure TEAM colour, so team identity
// survives on the model. Like the common goblin, each elite also gets a
// per-goblin skin shade and head shape (ears, nose, size, tilt) from
// GoblinLook.js.
//
// All kit materials are shared template materials flagged with
// userData.tintGroup (HumanLook.templateMaterial), so SoldierView HP-tints
// them through ExtraTints.js like every other clothing piece.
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
  variantParams,
  GOBLIN_T1_SLIM
} from './GoblinLook.js';
import { templateMaterial } from './HumanLook.js';
import { clothMaterial } from './GoblinCloth.js';
import { createTeamMarks } from './GoblinTeamMarks.js';
import { rollEliteLook, ELITE_TUSK_COLOR } from './GoblinEliteLook.js';
import { addEliteHelm, addEliteTusks } from './GoblinEliteHead.js';
import { addGoblinSkullHelm } from './GoblinSkullHelm.js';
import { GOBLIN_TSHIRT_PROFILE, addEliteGear } from './GoblinEliteGear.js';

const GOBLIN_LEG_HIP_Y       = 0.21;
const GOBLIN_LEG_HIP_SPACING = 0.06;
const GOBLIN_LEG_RADIUS      = 0.022;
const GOBLIN_THIGH_LENGTH    = 0.105;
const GOBLIN_SHIN_LENGTH     = 0.105;

const GOBLIN_PELVIS_HALF_HEIGHT = 0.04;
const GOBLIN_TORSO_BOTTOM_Y = GOBLIN_LEG_HIP_Y - GOBLIN_PELVIS_HALF_HEIGHT;

const GOBLIN_WAIST_Y      = 0.40;
const GOBLIN_LOWER_TOP_Y  = 0.42;
const GOBLIN_TORSO_TOP_Y  = 0.66;

const GOBLIN_SLOUCH_RAD = 0.40;

const GOBLIN_UPPER_HEIGHT = GOBLIN_TORSO_TOP_Y - GOBLIN_WAIST_Y;
const GOBLIN_TOP_Y = GOBLIN_WAIST_Y + GOBLIN_UPPER_HEIGHT * Math.cos(GOBLIN_SLOUCH_RAD);
const GOBLIN_TOP_Z = GOBLIN_UPPER_HEIGHT * Math.sin(GOBLIN_SLOUCH_RAD);

const GOBLIN_HEAD_FORWARD_EXTRA = 0.025;
const GOBLIN_HEAD_Y = GOBLIN_TOP_Y + GOBLIN_HEAD_RADIUS * 0.60;
const GOBLIN_HEAD_Z = GOBLIN_TOP_Z + GOBLIN_HEAD_FORWARD_EXTRA;

const GOBLIN_WAIST_RADIUS = 0.093;

const GOBLIN_LOINCLOTH_LENGTH = 2.2;
const GOBLIN_LOINCLOTH_ARC    = 1.40;
const GOBLIN_LOINCLOTH_FLARE  = 1.50;

// Elite skin is pushed a little toward a darker, meaner green.
const ELITE_SKIN_DARK = new THREE.Color(0x3c4d2a);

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

// seed: any integer (SoldierMeshFactory passes the soldier id). Omit for a
// random look.
export function createGoblinEliteBody(color, seed, tier = 1, officer = false) {
  // Tier 3 and 4 (far): helm, shirt and rags stay, small gear and tusks go.
  const lite = tier >= 3;
  const look = rollGoblinLook(seed);
  const elite = rollEliteLook(seed);
  const group = new THREE.Group();

  const skin = goblinSkinColor(color, look).lerp(ELITE_SKIN_DARK, elite.skinDark);
  const mat = new THREE.MeshLambertMaterial({ color: skin });

  // Waist rags and loincloth: pure team colour.
  const ragMat = clothMaterial(look.wrapColor);
  const teamMat = createRagMaterial(color);
  const shirtMat = templateMaterial(elite.shirtColor);
  // Black iron (helm, pauldrons, belt, collar ring) and accent trim.
  const helmMat = templateMaterial(elite.helmColor, true);
  const trimMat = templateMaterial(elite.trimColor, true);

  // Lower torso first (instancer audit), then the head group. The elite gets
  // no random head cloth: the helm takes its place. Officers go bare-headed
  // (their rank is the skull pole, OfficerSkullPole.js).
  addLowerTorso(group, mat);
  const { head } = addGoblinHead(
    group, mat, look, GOBLIN_HEAD_Y, GOBLIN_HEAD_Z, { wrap: false, blocky: tier === 0, brow: officer, slim: tier === 1 });
  if (!officer) addEliteHelm(head, elite, helmMat, trimMat, tier === 0 ? 0.76 : tier === 1 ? 0.9 : 1);
  else {
    addGoblinSkullHelm(head, look.headVariant, variantParams(look.headVariant),
      GOBLIN_HEAD_RADIUS, tier === 0, tier === 1 ? GOBLIN_T1_SLIM : null);
  }
  if (elite.tusks !== 'none') {
    addEliteTusks(head, elite, templateMaterial(ELITE_TUSK_COLOR));
  }

  group.add(createWaistRags(ragMat, {
    waistY: GOBLIN_WAIST_Y,
    waistRadius: GOBLIN_WAIST_RADIUS,
    cachePrefix: 'goblinElite',
    seed,
    kit: look.kit.rags
  }));
  group.add(createLoincloth(ragMat, {
    waistY: GOBLIN_WAIST_Y,
    waistRadius: GOBLIN_WAIST_RADIUS,
    cachePrefix: 'goblinElite',
    seed,
    kit: look.kit.rags,
    lengthScale: GOBLIN_LOINCLOTH_LENGTH,
    arcRad:      GOBLIN_LOINCLOTH_ARC,
    flare:       GOBLIN_LOINCLOTH_FLARE
  }));
  group.add(createTeamMarks(teamMat, {
    waistY: GOBLIN_WAIST_Y,
    waistRadius: GOBLIN_WAIST_RADIUS,
    cachePrefix: 'goblinElite',
    seed,
    kit: look.kit.rags,
    lengthScale: GOBLIN_LOINCLOTH_LENGTH,
    arcRad:      GOBLIN_LOINCLOTH_ARC,
    flare:       GOBLIN_LOINCLOTH_FLARE
  }));

  const upperPivot = addUpperTorsoAndHunch(group, mat);
  // Broader chest per elite; shirt and gear live in the pivot and follow.
  upperPivot.scale.set(elite.bulk, 1, elite.bulk);
  addTShirt(upperPivot, shirtMat);
  if (!lite) addEliteGear(upperPivot, elite, helmMat, trimMat, GOBLIN_SLOUCH_RAD);
  addGoblinLegs(group, mat);

  group.userData.baseMaterial = mat;
  group.userData.ragMaterial = ragMat;
  group.userData.teamMaterial = teamMat;
  group.userData.liveryMaterial = shirtMat;
  return group;
}

function addLowerTorso(group, mat) {
  const geo = cachedGeometry('goblinElite.lowerSkinGeo', () =>
    new THREE.LatheGeometry(GOBLIN_LOWER_PROFILE, GOBLIN_TORSO_RADIAL_SEGMENTS));
  group.add(new THREE.Mesh(geo, mat));
}

function addUpperTorsoAndHunch(group, mat) {
  const pivot = new THREE.Group();
  pivot.position.set(0, GOBLIN_WAIST_Y, 0);
  pivot.rotation.x = GOBLIN_SLOUCH_RAD;

  const geo = cachedGeometry('goblinElite.upperSkinGeo', () => {
    const humpGeo = new THREE.SphereGeometry(HUMP_RADIUS, 8, 6);
    humpGeo.scale(1.20, 0.85, 0.95);
    return mergeGeometries([
      { geometry: new THREE.LatheGeometry(GOBLIN_UPPER_PROFILE, GOBLIN_TORSO_RADIAL_SEGMENTS) },
      { geometry: humpGeo, matrix: partMatrix(0, HUMP_LOCAL_Y, HUMP_LOCAL_Z) }
    ]);
  });
  pivot.add(new THREE.Mesh(geo, mat));
  group.add(pivot);
  return pivot;
}

// Black t-shirt: a lathe shell outside the upper torso, in the same pivot so
// it follows the hunch.
function addTShirt(pivot, shirtMat) {
  const geo = cachedGeometry('goblinElite.tshirtGeo', () =>
    new THREE.LatheGeometry(GOBLIN_TSHIRT_PROFILE, GOBLIN_TORSO_RADIAL_SEGMENTS));
  pivot.add(new THREE.Mesh(geo, shirtMat));
}

// --- legs ---------------------------------------------------------------------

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