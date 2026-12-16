// ===== src/render/mesh/MediumHumanBody.js =====
// LOD tier 2 (medium) human body. Same look as the detailed tier, fewer parts:
// team-colour torso, skin-colour head, trouser-colour legs and band below the
// belt, and the same per-soldier outfit (see HumanLook.js). Everything is a
// flat colour.
//
// Differences from the detailed tier: no head hair (beards stay, mustache and
// goatee do not), a 10-segment torso and an 8x6 head, and single-piece legs (no knee pivot). The outfit geometries are
// the SAME cached geometries the detailed tier uses, so tiers 1 and 2 share
// instanced buckets and a soldier does not change colours when the LOD tier
// changes (same seed => same look).
import * as THREE from 'three';
import { HelmetFactory } from '../HelmetFactory.js';
import { HERDER_HAT, addHerderHair } from './HerderHair.js';
import { cachedGeometry } from './MeshCache.js';
import { NECK_HUMAN } from '../gore/HeadCut.js';
import {
  humanTorsoProfile,
  rollHumanLook,
  templateMaterial,
  addHumanOutfit,
  facialHairGeometry
} from './HumanLook.js';

const HEAD_Y = 1.02;
const HEAD_RADIUS = 0.16;

// Single-piece legs: one cylinder per leg on a hip pivot, same userData
// contract as MediumModels.addMediumLegs (null knees). The geometry key and
// shape match MediumModels so the cached geometry is shared.
function addLegs(group, mat) {
  const legGeo = cachedGeometry('medium.legGeo.0.3.0.035', () =>
    new THREE.CylinderGeometry(0.035, 0.035, 0.30, 4));

  const makeLeg = (x) => {
    const hip = new THREE.Group();
    hip.position.set(x, 0.30, 0);
    const leg = new THREE.Mesh(legGeo, mat);
    leg.position.y = -0.15;
    hip.add(leg);
    return hip;
  };

  const left = makeLeg(-0.08);
  const right = makeLeg(0.08);
  group.add(left);
  group.add(right);

  group.userData.legLeftPivot = left;
  group.userData.legRightPivot = right;
  group.userData.legLeftKnee = null;
  group.userData.legRightKnee = null;
}

// seed: any integer (SoldierMeshFactory passes the soldier id).
export function createMediumHumanBody(color, helmetType, seed) {
  const look = rollHumanLook(helmetType, seed);
  const group = new THREE.Group();

  // Torso first (instancer audit): team colour, per-instance template.
  const torsoMat = new THREE.MeshLambertMaterial({ color });
  const torsoGeo = cachedGeometry('medium.humanTorsoGeo.v2', () =>
    new THREE.LatheGeometry(humanTorsoProfile(), 10));
  group.add(new THREE.Mesh(torsoGeo, torsoMat));

  // Head: skin tone, own mesh.
  const skinMat = new THREE.MeshLambertMaterial({ color: look.skin });
  const headGeo = cachedGeometry('medium.humanHeadGeo.v2', () =>
    new THREE.SphereGeometry(HEAD_RADIUS, 8, 6));
  const head = new THREE.Mesh(headGeo, skinMat);
  head.position.y = HEAD_Y;
  head.userData.goreHead = true;
  group.userData.goreNeck = NECK_HUMAN;
  group.add(head);

  // Beards only: mustache and goatee are too small to read at this distance.
  const hasBeard = look.facialHair === 'shortBeard' || look.facialHair === 'fullBeard';
  const herder = helmetType === HERDER_HAT;
  const bare = !helmetType;
  const hairMat = herder || bare || hasBeard ? new THREE.MeshLambertMaterial({ color: look.hair, side: THREE.DoubleSide }) : null;
  if (herder) addHerderHair(group, look.hairStyle, hairMat, HEAD_Y);
  if (bare) {
    // Soldier hair down to the ears (same reach as the detailed tier's cap).
    const cap = new THREE.Mesh(cachedGeometry(`medium.hairCap.${look.hairStyle % 3}`, () =>
      new THREE.SphereGeometry(HEAD_RADIUS + 0.002, 8, 5, Math.PI * 0.86, Math.PI * 1.28,
        Math.PI / 2, [0.15, 0.25, 0.35][look.hairStyle % 3] * Math.PI)), hairMat);
    cap.position.y = HEAD_Y;
    cap.userData.goreHead = true;
    group.add(cap);
  }
  if (hasBeard) {
    const beard = new THREE.Mesh(facialHairGeometry(look.facialHair), hairMat);
    beard.position.y = HEAD_Y;
    beard.userData.noShadow = true;
    beard.userData.facialHair = true;
    beard.userData.goreHead = true;
    group.add(beard);
  }

  // Legs: trousers.
  const legMat = templateMaterial(look.pants);
  addLegs(group, legMat);

  // Pants band, belt, armor, scarf, sash, mantle.
  addHumanOutfit(group, look);

  const helmet = HelmetFactory.createForType(helmetType, color, seed);
  if (helmet) {
    helmet.userData.goreHead = true;
    group.add(helmet);
  }

  group.userData.baseMaterial = torsoMat;
  group.userData.skinMaterial = skinMat;
  if (hairMat) group.userData.hairMaterial = hairMat;
  group.userData.legMaterial = legMat;
  return group;
}
