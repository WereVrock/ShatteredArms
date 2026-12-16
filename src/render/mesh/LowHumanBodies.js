// ===== src/render/mesh/LowHumanBodies.js =====
// LOD tier 3 (simple) and tier 4 (ultra) human bodies. Flat colours only:
// team-colour torso, skin head, trouser-colour lower body. Same look rolled
// from the same seed as the higher tiers, so a soldier keeps its colours when
// the LOD tier changes.
import * as THREE from 'three';
import { HelmetFactory } from '../HelmetFactory.js';
import { HERDER_HAT, addHerderHair } from './HerderHair.js';
import { cachedGeometry, cachedMaterial } from './MeshCache.js';
import { mergeGeometries, partMatrix } from './MeshMerge.js';
import { addLegs } from './LegBuilder.js';
import { createSimpleHelmet } from './SimpleModels.js';
import {
  HUMAN_BELT_Y,
  HUMAN_TORSO_BOTTOM_Y,
  rollHumanLook,
  templateMaterial
} from './HumanLook.js';

function noShadowMesh(geometry, material) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.userData.noShadow = true;
  return mesh;
}

// ---------------------------------------------------------------------------
// tier 3 - simple
// ---------------------------------------------------------------------------

// Hexagonal trunk 0.175 (y 0.25) -> 0.158 (y 1.05).
function simpleRadiusAt(y) {
  return 0.175 + (0.158 - 0.175) * ((y - 0.25) / 0.80);
}

export function createSimpleHumanBody(color, helmetType, seed) {
  const look = rollHumanLook(helmetType, seed);
  const group = new THREE.Group();

  // Torso first (instancer audit).
  const torsoMat = new THREE.MeshLambertMaterial({ color });
  const torsoGeo = cachedGeometry('simple.humanTorsoGeo.v2', () => {
    const g = new THREE.CylinderGeometry(0.158, 0.175, 0.80, 6);
    g.translate(0, 0.65, 0);
    return g;
  });
  group.add(new THREE.Mesh(torsoGeo, torsoMat));

  // Head: skin.
  const skinMat = new THREE.MeshLambertMaterial({ color: look.skin });
  const headGeo = cachedGeometry('simple.humanHeadGeo.v2', () =>
    new THREE.SphereGeometry(0.16, 6, 5));
  const head = new THREE.Mesh(headGeo, skinMat);
  head.position.y = 1.02;
  group.add(head);

  // Trouser band below the belt.
  const pantsMat = templateMaterial(look.pants);
  const bandGeo = cachedGeometry('simple.humanPantsBandGeo', () => {
    const h = HUMAN_BELT_Y - HUMAN_TORSO_BOTTOM_Y;
    const g = new THREE.CylinderGeometry(
      simpleRadiusAt(HUMAN_BELT_Y) + 0.005,
      simpleRadiusAt(HUMAN_TORSO_BOTTOM_Y) + 0.005,
      h, 6, 1, true);
    g.translate(0, HUMAN_TORSO_BOTTOM_Y + h / 2, 0);
    return g;
  });
  group.add(noShadowMesh(bandGeo, pantsMat));

  // Belt.
  const beltGeo = cachedGeometry('simple.humanBeltGeo', () => {
    const r = simpleRadiusAt(HUMAN_BELT_Y) + 0.008;
    const g = new THREE.CylinderGeometry(r, r, 0.05, 6, 1, true);
    g.translate(0, HUMAN_BELT_Y, 0);
    return g;
  });
  group.add(noShadowMesh(beltGeo, templateMaterial(look.leather)));

  // Legs: the shared two-piece legs, in trouser colour.
  const legMat = templateMaterial(look.pants);
  addLegs(group, legMat);

  // One accent mesh at most: cloth sash/mantle (unarmoured and medium) or
  // metal shoulder pads (+ chest plate on heavy).
  const armored = look.tier === 'medium' || look.tier === 'heavy';
  if (armored) {
    const heavy = look.tier === 'heavy';
    const geo = cachedGeometry(`simple.humanMetal.${heavy ? 'h' : 'm'}`, () => {
      const pad = new THREE.SphereGeometry(0.08, 6, 4);
      const entries = [
        { geometry: pad, matrix: partMatrix(-0.17, 0.85, 0) },
        { geometry: pad, matrix: partMatrix(0.17, 0.85, 0) }
      ];
      if (heavy) {
        entries.push({
          geometry: new THREE.BoxGeometry(0.2, 0.24, 0.03),
          matrix: partMatrix(0, 0.68, simpleRadiusAt(0.68) + 0.012)
        });
      }
      return mergeGeometries(entries);
    });
    group.add(noShadowMesh(geo, templateMaterial(look.metal)));
  } else if (look.sash || look.mantle) {
    const key = `simple.humanCloth.${look.sash ? 1 : 0}${look.mantle ? 1 : 0}`;
    const geo = cachedGeometry(key, () => {
      const entries = [];
      if (look.sash) {
        entries.push({
          geometry: new THREE.BoxGeometry(0.07, 0.46, 0.02),
          matrix: partMatrix(0, 0.68, simpleRadiusAt(0.68) + 0.012, 0, 0, 0.5)
        });
      }
      if (look.mantle) {
        entries.push({
          geometry: new THREE.BoxGeometry(0.30, 0.34, 0.02),
          matrix: partMatrix(0, 0.75, -(simpleRadiusAt(0.75) * 0.87 + 0.012))
        });
      }
      return mergeGeometries(entries);
    });
    group.add(noShadowMesh(geo, templateMaterial(look.cloth)));
  }

  if (!helmetType) {
    const hairMat = cachedMaterial(`simple.herderHair.${look.hair}`, () =>
      new THREE.MeshLambertMaterial({ color: look.hair, side: THREE.DoubleSide }));
    // Bare head: soldier hair down to the ears (herder hair is Free Folk only).
    const cap = new THREE.Mesh(cachedGeometry(`simple.hairCap.${look.hairStyle % 3}`, () =>
      new THREE.SphereGeometry(0.162, 6, 4, Math.PI * 0.86, Math.PI * 1.28,
        Math.PI / 2, [0.15, 0.25, 0.35][look.hairStyle % 3] * Math.PI)), hairMat);
    cap.position.y = head.position.y;
    group.add(cap);
  } else if (helmetType === HERDER_HAT) {
    const hairMat = cachedMaterial(`simple.herderHair.${look.hair}`, () =>
      new THREE.MeshLambertMaterial({ color: look.hair, side: THREE.DoubleSide }));
    addHerderHair(group, look.hairStyle, hairMat, head.position.y);
    group.add(HelmetFactory.createForType(helmetType, color, seed));
  } else if (helmetType) {
    group.add(createSimpleHelmet(color));
  }

  group.userData.baseMaterial = torsoMat;
  group.userData.skinMaterial = skinMat;
  group.userData.legMaterial = legMat;
  return group;
}

// ---------------------------------------------------------------------------
// tier 4 - ultra
// ---------------------------------------------------------------------------
//
// Three flat-colour boxes: torso (team), head (skin), lower body (trousers).
// No leg pivots (SoldierView skips the walk cycle when they are absent). The
// torso keeps its top at y=1.05 and the head sits where it always did; the
// torso box now ends at the belt line and the trouser box covers 0..belt.
export function createUltraHumanBody(color, helmetType, seed) {
  const look = rollHumanLook(helmetType, seed);
  const group = new THREE.Group();

  const torsoMat = cachedMaterial(`ultraHuman.torsoMat.${color}`, () =>
    new THREE.MeshLambertMaterial({ color }));
  const torsoGeo = cachedGeometry('ultraHuman.torsoGeo', () => {
    const g = new THREE.BoxGeometry(0.34, 1.05 - HUMAN_BELT_Y, 0.24);
    g.translate(0, (1.05 + HUMAN_BELT_Y) / 2, 0);
    return g;
  });
  group.add(new THREE.Mesh(torsoGeo, torsoMat));

  const headGeo = cachedGeometry('ultraHuman.headGeo', () => {
    const g = new THREE.BoxGeometry(0.24, 0.24, 0.216);
    g.translate(0, 1.15, 0);
    return g;
  });
  group.add(new THREE.Mesh(headGeo, templateMaterial(look.skin)));

  const pantsGeo = cachedGeometry('ultraHuman.pantsGeo', () => {
    const g = new THREE.BoxGeometry(0.30, HUMAN_BELT_Y, 0.22);
    g.translate(0, HUMAN_BELT_Y / 2, 0);
    return g;
  });
  group.add(noShadowMesh(pantsGeo, templateMaterial(look.pants)));

  group.userData.baseMaterial = torsoMat;
  return group;
}
