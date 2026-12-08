// ===== CrossbowBuilder.js =====
// Handheld crossbow (dwarf Thunderer), aimed along +Z, prod lying flat.
// The goblin crew weapon is a different model: see MegabowBuilder.js.
//
// Publishes the same userData contract as BowBuilder (limb pivots, two string
// halves, nocked arrow, limbLength), so layoutBowString and the bow draw
// animation drive it unchanged. The prod sits in a group rolled 90 degrees,
// which turns the bow's vertical plane into the crossbow's horizontal one.
import * as THREE from 'three';
import { cachedGeometry, cachedMaterial } from './MeshCache.js';
import { createArrowProjectile } from './ArrowBuilder.js';
import { layoutBowString } from './BowBuilder.js';
import { mergeGeometries } from './MeshMerge.js';

const LIMB_LENGTH = 0.21;
const LIMB_BULGE = 0.07;
const PROD_Z = 0.16;       // where the prod crosses the stock
const BOLT_SCALE = 0.7;    // a bolt is shorter than an arrow

function box(w, h, d, x, y, z) {
  const g = new THREE.BoxGeometry(w, h, d);
  g.translate(x, y, z);
  return { geometry: g, matrix: new THREE.Matrix4() };
}

export function createCrossbow() {
  const group = new THREE.Group();

  const woodMat = cachedMaterial('crossbow.wood', () =>
    new THREE.MeshLambertMaterial({ color: 0x5a3a1e }));
  const steelMat = cachedMaterial('crossbow.steel', () =>
    new THREE.MeshLambertMaterial({ color: 0x6d7279 }));
  const stringMat = cachedMaterial('crossbow.string', () =>
    new THREE.MeshLambertMaterial({ color: 0xdddddd }));

  // Stock and butt.
  group.add(new THREE.Mesh(cachedGeometry('crossbow.stock', () => mergeGeometries([
    box(0.055, 0.05, 0.46, 0, -0.02, -0.01),
    box(0.065, 0.09, 0.11, 0, -0.045, -0.22)
  ])), woodMat));

  // Lock plate, trigger and the foot stirrup in front of the prod.
  group.add(new THREE.Mesh(cachedGeometry('crossbow.fittings', () => mergeGeometries([
    box(0.07, 0.03, 0.07, 0, -0.02, -0.04),
    box(0.015, 0.07, 0.02, 0, -0.075, -0.06),
    box(0.075, 0.07, 0.05, 0, -0.02, PROD_Z + 0.05),
    box(0.015, 0.015, 0.09, -0.04, -0.02, PROD_Z + 0.11),
    box(0.015, 0.015, 0.09, 0.04, -0.02, PROD_Z + 0.11),
    box(0.095, 0.015, 0.015, 0, -0.02, PROD_Z + 0.155)
  ])), steelMat));

  const prod = new THREE.Group();
  prod.position.set(0, 0, PROD_Z);
  prod.rotation.z = Math.PI / 2;
  group.add(prod);

  const limbGeo = cachedGeometry('crossbow.limb', () => {
    const points = [];
    for (let i = 0; i <= 8; i++) {
      const t = i / 8;
      points.push(new THREE.Vector3(0, LIMB_LENGTH * t, Math.sin(t * Math.PI) * LIMB_BULGE));
    }
    return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), 8, 0.022, 5, false);
  });
  const topLimbPivot = new THREE.Group();
  topLimbPivot.add(new THREE.Mesh(limbGeo, steelMat));
  const bottomLimbPivot = new THREE.Group();
  const bottomLimb = new THREE.Mesh(limbGeo, steelMat);
  bottomLimb.rotation.z = Math.PI;
  bottomLimbPivot.add(bottomLimb);

  const stringGeo = cachedGeometry('crossbow.stringHalf', () =>
    new THREE.CylinderGeometry(0.008, 0.008, 1.0, 5));
  const topString = new THREE.Mesh(stringGeo, stringMat);
  const bottomString = new THREE.Mesh(stringGeo, stringMat);
  prod.add(topLimbPivot, bottomLimbPivot, topString, bottomString);

  // The view writes the bolt's position (along Z), so the lift onto the
  // stock and the shortening live on a holder.
  const boltHolder = new THREE.Group();
  boltHolder.position.set(0, 0.022, PROD_Z);
  boltHolder.scale.z = BOLT_SCALE;
  const nockedArrow = createArrowProjectile();
  nockedArrow.visible = false;
  boltHolder.add(nockedArrow);
  group.add(boltHolder);

  group.userData.topLimbPivot = topLimbPivot;
  group.userData.bottomLimbPivot = bottomLimbPivot;
  group.userData.topString = topString;
  group.userData.bottomString = bottomString;
  group.userData.nockedArrow = nockedArrow;
  group.userData.limbLength = LIMB_LENGTH;

  layoutBowString(group, 0, 0);

  return group;
}
