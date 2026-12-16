// ===== src/render/mesh/ArcherGambeson.js =====
// Experimental (LOD 1000) look for unarmoured men (hood / cap: the archers): a
// medieval gambeson, the quilted, padded jerkin an archer wore instead of mail.
// Team colour, hem at the hips (no skirt), puffy quilt rows and channels, a
// leather belt with a pouch and a dagger, laces at the throat.
//
// Used by SurcoatLook.addSurcoat for the 'cloth' tier; it shares that file's
// emblem + back-emblem machinery through the same [y, extra radius] profile.
//
// radiusAt(profile, y) is SurcoatLook's coatRadiusAt (passed in, so this file
// does not import it back).
import * as THREE from 'three';
import { mergeGeometries, partMatrix } from './MeshMerge.js';

export const GAMBESON_BELT_Y = 0.47;
// How far a quilt puff stands proud of the base surface.
export const QUILT = 0.007;

// [y, radius added to the torso]. Bottom to top. A little puffier than the tunic.
export const GAMBESON = [
  [0.33, 0.036], [0.40, 0.030], [GAMBESON_BELT_Y, 0.022],
  [0.54, 0.036], [0.66, 0.044], [0.78, 0.040], [0.86, 0.030], [0.89, 0.020]
];

const Y0 = 0.33, Y1 = 0.89;
const ROW = 0.07;       // height of one quilted row
const CHANNELS = 8;     // |sin(8a)| = 16 puffs round the body

// Quilted jerkin: a lathe whose radius swells in puffs between stitched seams.
export function gambesonGeometry(radiusAt) {
  const rows = 26;
  const pts = [];
  for (let j = 0; j <= rows; j++) {
    const y = Y0 + (Y1 - Y0) * j / rows;
    pts.push(new THREE.Vector2(radiusAt(GAMBESON, y), y));
  }
  const g = new THREE.LatheGeometry(pts, 48);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const r = Math.hypot(x, z);
    if (r < 1e-6) continue;
    const a = Math.atan2(x, z);
    const puff = Math.pow(Math.abs(Math.sin(Math.PI * (y - Y0) / ROW)), 0.6)
      * Math.pow(Math.abs(Math.sin(CHANNELS * a)), 0.6);
    const k = (r + QUILT * puff) / r;
    p.setXYZ(i, x * k, y, z * k);
  }
  g.computeVertexNormals();
  return g;
}

// Leather (belt, buckle, pouch, dagger grip, throat laces) and metal (dagger
// guard + pommel), as two merged geometries.
export function gambesonKit(radiusAt) {
  const base = (y) => radiusAt(GAMBESON, y) + QUILT;
  const rb = base(GAMBESON_BELT_Y) + 0.006;
  const leather = [];
  const metal = [];
  const put = (list, geometry, x, y, z, ry = 0) =>
    list.push({ geometry, matrix: partMatrix(x, y, z, 0, ry, 0) });

  const ring = new THREE.CylinderGeometry(rb, rb, 0.05, 20, 1, true);
  put(leather, ring, 0, GAMBESON_BELT_Y, 0);
  put(leather, new THREE.BoxGeometry(0.05, 0.05, 0.02), 0, GAMBESON_BELT_Y, rb + 0.004);

  // Pouch on the right front hip, dagger on the left.
  const side = (a, r) => [r * Math.sin(a), r * Math.cos(a)];
  const [px, pz] = side(-0.95, rb + 0.022);
  put(leather, new THREE.BoxGeometry(0.075, 0.085, 0.045), px, GAMBESON_BELT_Y - 0.07, pz, -0.95);
  put(leather, new THREE.BoxGeometry(0.08, 0.02, 0.05), px, GAMBESON_BELT_Y - 0.032, pz, -0.95);
  const [dx, dz] = side(1.0, rb + 0.02);
  put(leather, new THREE.CylinderGeometry(0.014, 0.007, 0.17, 6), dx, GAMBESON_BELT_Y - 0.1, dz, 1.0);
  put(leather, new THREE.CylinderGeometry(0.011, 0.011, 0.06, 6), dx, GAMBESON_BELT_Y + 0.045, dz, 1.0);
  put(metal, new THREE.BoxGeometry(0.06, 0.012, 0.02), dx, GAMBESON_BELT_Y + 0.01, dz, 1.0);
  put(metal, new THREE.SphereGeometry(0.014, 6, 5), dx, GAMBESON_BELT_Y + 0.082, dz, 1.0);

  // Throat laces: a centre cord and three cross ties above the emblem.
  const lace = (y) => base(y) + 0.003;
  put(leather, new THREE.BoxGeometry(0.006, 0.09, 0.005), 0, 0.82, lace(0.82));
  for (const y of [0.79, 0.82, 0.85]) {
    put(leather, new THREE.BoxGeometry(0.05, 0.006, 0.006), 0, y, lace(y));
  }
  return { leather: mergeGeometries(leather), metal: mergeGeometries(metal) };
}
