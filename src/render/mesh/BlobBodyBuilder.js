// ===== src/render/mesh/BlobBodyBuilder.js =====
// Bad-North-style blob body: a nearly straight lathe torso, sphere head, hair
// on the back of the head, the shared legs, and a per-soldier outfit (see
// HumanLook.js). Built from primitives with no external assets.
//
// COLOUR
// Upper torso = team colour (the dominant colour). Everything else is chosen
// per soldier by rollHumanLook(helmetType, seed): skin, hair, trousers (the
// legs and the band below the belt), belt and armor. The same seed always
// yields the same look, so a soldier does not change when the LOD tier
// rebuilds its model.
//
// MATERIALS
// Torso, head and hair carry per-instance base colours, so they stay separate
// meshes. Legs and outfit use shared template materials flagged with
// userData.tintGroup; SoldierView tints them via ExtraTints.js. Every geometry
// is cached (MeshCache.js).
//
// Legs stay separate: each hip and knee is a live pivot. For foot soldiers the
// composer bakes the walk cycle into one pose mesh; SoldierView then gives that
// mesh userData.legMaterial (the trousers) via ExtraTints.initExtraTints.
//
// The helmet (from HelmetFactory) is added on top of the head; hair pokes out
// from under it at the back.
import * as THREE from 'three';
import { addSurcoat } from './SurcoatLook.js';
import { HelmetFactory } from '../HelmetFactory.js';
import { HERDER_HAT, addHerderHair } from './HerderHair.js';
import { addLegs } from './LegBuilder.js';
import { NECK_HUMAN } from '../gore/HeadCut.js';
import { cachedGeometry, cachedMaterial } from './MeshCache.js';
import {
  buildHumanHeadGeometry,
  buildHumanHairGeometry,
  buildHumanBrowsGeometry,
  buildHumanEyesGeometry,
  HUMAN_BLOCKY_FACE_SCALE_X
} from './BlockyHead.js';
import {
  humanTorsoProfile,
  rollHumanLook,
  templateMaterial,
  addHumanOutfit,
  facialHairGeometry
} from './HumanLook.js';

// Head centre. HelmetFactory.HEAD_Y MUST match this value (1.02).
// Kept as a literal on purpose: importing HUMAN_TORSO_TOP_Y from HumanLook.js
// made this module fail to load whenever the copy on disk was stale and did
// not export that name, which took down every tier-1 soldier.
export const BLOB_HEAD_Y = 1.02;

const HEAD_RADIUS = 0.16;

const TORSO_RADIAL_SEGMENTS = 12;
const HEAD_LAT_SEGMENTS = 10;
const HEAD_LON_SEGMENTS = 8;

// Hair geometry builders: SphereGeometry sectors centred on the head centre
// covering the BACK (-Z) of the head. HAIR_RADIUS sits just outside the head
// sphere and inside every helmet's rim radius, so hair never pokes through a
// helmet. Theta length sets how far down the back of the head the hair reaches.
const HAIR_RADIUS = HEAD_RADIUS + 0.002;

// Spans a little past the ears on both sides (phi 0.86..2.14 PI), so the hair
// comes forward to the ears instead of stopping behind them.
function makeHairCap(downThetaLength) {
  return new THREE.SphereGeometry(
    HAIR_RADIUS, 10, 6,
    Math.PI * 0.86, Math.PI * 1.28,
    Math.PI / 2, downThetaLength
  );
}

function buildShortHair() {
  return makeHairCap(0.15 * Math.PI);
}

function buildMediumHair() {
  return makeHairCap(0.25 * Math.PI);
}

function buildLongHair() {
  return makeHairCap(0.35 * Math.PI);
}

const HAIR_BUILDERS = [buildShortHair, buildMediumHair, buildLongHair];

// Beards are built for the sphere head; the tier 0 face is narrower.
function blockyFacialHairGeometry(style) {
  const base = facialHairGeometry(style, true);
  if (!base) return null;
  return cachedGeometry(`human.face.${style}.blocky`, () =>
    base.clone().scale(HUMAN_BLOCKY_FACE_SCALE_X, 1, 1));
}

// seed: any integer (SoldierMeshFactory passes the soldier id). Omit for a
// random look.
// blocky: tier 0 (close-up) builds a squarish, faceted head with nose, ears,
// brows (bare head or hood only) and eyes instead of the sphere (see
// BlockyHead.js), and narrows the beard to fit. Everything else is identical,
// so the same seed gives the same soldier at every tier.
// surcoat: LOD 1000 only. Armoured men wear a team-colour surcoat with a white
// castle over their armour (SurcoatLook.js).
export function createBlobBody(color, helmetType, seed, blocky = false, surcoat = false) {
  // The surcoat / gambeson is the MERCENARY outfit. Free Folk (herder hat) keep
  // their plain militia clothes.
  if (helmetType === HERDER_HAT) surcoat = false;
  const look = rollHumanLook(helmetType, seed);
  const group = new THREE.Group();

  // Torso FIRST: the instancer's flicker audit treats the first emitted mesh
  // as the body origin.
  const torsoMat = new THREE.MeshLambertMaterial({ color });
  const torsoGeo = cachedGeometry('blob.torsoGeo.v2', () =>
    new THREE.LatheGeometry(humanTorsoProfile(), TORSO_RADIAL_SEGMENTS));
  group.add(new THREE.Mesh(torsoGeo, torsoMat));

  // Head: skin tone from the look.
  const headGeo = blocky
    ? cachedGeometry('blob.headGeo.blocky', buildHumanHeadGeometry)
    : cachedGeometry('blob.headGeo', () =>
      new THREE.SphereGeometry(HEAD_RADIUS, HEAD_LAT_SEGMENTS, HEAD_LON_SEGMENTS));
  const headMat = new THREE.MeshLambertMaterial({ color: look.skin });
  const headMesh = new THREE.Mesh(headGeo, headMat);
  headMesh.position.y = BLOB_HEAD_Y;
  headMesh.userData.goreHead = true;
  group.userData.goreNeck = NECK_HUMAN;
  group.add(headMesh);

  // Hair: style + colour from the look.
  const hairStyle = look.hairStyle % HAIR_BUILDERS.length;
  const hairMat = new THREE.MeshLambertMaterial({ color: look.hair, side: THREE.DoubleSide });
  // Brows show on bare heads and under the pushed-back hood.
  const brows = !HelmetFactory._builders[helmetType] || helmetType === 'hood';
  if (helmetType === HERDER_HAT) {
    // Free folk (herder hat) keep the herder's hair.
    addHerderHair(group, hairStyle, hairMat, BLOB_HEAD_Y);
  } else {
    // Everyone else (bare heads included) wears the soldier hair, down to the ears.
    const hairGeo = blocky
      ? cachedGeometry(`blob.hairGeo.blocky.${brows ? 'brow' : 'nobrow'}.${hairStyle}`,
        () => buildHumanHairGeometry(hairStyle, brows))
      : cachedGeometry(`blob.hairGeo.v2.${hairStyle}`, () => HAIR_BUILDERS[hairStyle]());
    const hairMesh = new THREE.Mesh(hairGeo, hairMat);
    hairMesh.position.y = BLOB_HEAD_Y;
    hairMesh.userData.goreHead = true;
    group.add(hairMesh);
  }

  if (blocky) {
    const eyeMat = cachedMaterial('blob.eyeMat', () =>
      new THREE.MeshLambertMaterial({ color: 0x1a1612 }));
    const eyes = new THREE.Mesh(
      cachedGeometry('blob.eyesGeo.blocky', buildHumanEyesGeometry), eyeMat);
    eyes.position.y = BLOB_HEAD_Y;
    eyes.userData.noShadow = true;
    eyes.userData.goreHead = true;
    group.add(eyes);
  }

  // Facial hair: same material as the hair, so it tints with it.
  // The tier 0 face is narrower than the sphere: the beard is pulled in to match.
  const faceGeo = blocky
    ? blockyFacialHairGeometry(look.facialHair)
    : facialHairGeometry(look.facialHair);
  if (faceGeo) {
    const faceMesh = new THREE.Mesh(faceGeo, hairMat);
    faceMesh.position.y = BLOB_HEAD_Y;
    faceMesh.userData.noShadow = true;
    faceMesh.userData.goreHead = true;
    faceMesh.userData.facialHair = true;   // RaceBodies strips it from elves
    group.add(faceMesh);
  }

  // Legs are trousers (same colour as the band below the belt).
  const legMat = templateMaterial(look.pants);
  addLegs(group, legMat);

  // Pants band, belt, armor, scarf, sash, mantle.
  addHumanOutfit(group, look, surcoat);
  if (surcoat) addSurcoat(group, look, torsoMat, seed);

  // Helmet is data-driven from UnitType.helmetType. null / unknown leaves the
  // head sphere bare.
  const helmet = HelmetFactory.createForType(helmetType, color, seed);
  if (helmet) {
    if (blocky && helmetType !== HERDER_HAT) {
      // The tier 0 head is slimmer than the sphere the helmets were sized for:
      // narrow them to hug it (the hood is also shorter), about the head centre.
      const hood = helmetType === 'hood';
      const sy = hood ? 0.72 : 1;
      helmet.scale.set(hood ? 0.8 : 0.94, sy, hood ? 0.9 : 1);
      helmet.position.y = BLOB_HEAD_Y * (1 - sy);
    }
    helmet.userData.goreHead = true;
    group.add(helmet);
  }

  group.userData.baseMaterial = torsoMat;
  group.userData.skinMaterial = headMat;
  group.userData.hairMaterial = hairMat;
  // Used by ExtraTints.initExtraTints to colour the baked walk-pose leg mesh.
  group.userData.legMaterial = legMat;
  return group;
}
