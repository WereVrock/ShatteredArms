// ===== src/render/mesh/GoblinEliteHead.js =====
// Elite head kit, HEAD-LOCAL space (origin = head centre, +Z = face):
//   - five helm styles (horned, bull, crest, spiked, plated)
//   - optional bone tusks
// Each helm is two cached geometries: DARK (black iron) and TRIM (accent
// colour). Parented to the head group, so it follows head size and tilt.
import * as THREE from 'three';
import { cachedGeometry } from './MeshCache.js';
import { mergeGeometries, partMatrix, poseMatrix } from './MeshMerge.js';
import { GOBLIN_HEAD_RADIUS } from './GoblinLook.js';
import { spikeEntry } from './GoblinEliteParts.js';

const R = GOBLIN_HEAD_RADIUS;
const DOME_R = R + 0.018;
const DOME_PHI = Math.PI * 0.46;
const DOME_Y_SCALE = 0.95;
// Rim sits just above the head's equator so the ears come out under it.
const RIM_Y = DOME_R * Math.cos(DOME_PHI) * DOME_Y_SCALE;
const RIM_R = DOME_R * Math.sin(DOME_PHI);

const UP = new THREE.Vector3(0, 1, 0);
const ONE = new THREE.Vector3(1, 1, 1);

const HORN_SCALE = { short: 0.80, normal: 1.0, long: 1.25 };
const TUSK_LENGTH = { short: 0.050, long: 0.075 };

// Horn centre lines for side = +1 (x is mirrored for the other side).
const HORN_SPECS = {
  // Leaves the side of the head, sweeps out and up, curls forward at the tip.
  horned: {
    pts: [
      [0.085, 0.075, 0.005],
      [0.150, 0.105, 0.010],
      [0.195, 0.165, 0.025],
      [0.200, 0.235, 0.055],
      [0.178, 0.285, 0.085]
    ],
    radii: [0.026, 0.021, 0.015, 0.009, 0.0]
  },
  // Heavy bull horns: out to the side, then up and forward.
  bull: {
    pts: [
      [0.088, 0.060, 0.020],
      [0.155, 0.070, 0.035],
      [0.210, 0.100, 0.065],
      [0.235, 0.155, 0.105],
      [0.225, 0.225, 0.150]
    ],
    radii: [0.029, 0.024, 0.017, 0.010, 0.0]
  }
};

function domeEntry() {
  const g = new THREE.SphereGeometry(DOME_R, 12, 7, 0, Math.PI * 2, 0, DOME_PHI);
  g.scale(1, DOME_Y_SCALE, 1);
  return { geometry: g };
}

function rimEntry() {
  return {
    geometry: new THREE.TorusGeometry(RIM_R, 0.011, 5, 16),
    matrix: partMatrix(0, RIM_Y, 0, Math.PI / 2, 0, 0)
  };
}

// Point on the dome surface. polar: angle from the top, azimuth: 0 = front.
function domePoint(polar, azimuth) {
  return new THREE.Vector3(
    DOME_R * Math.sin(polar) * Math.sin(azimuth),
    DOME_R * DOME_Y_SCALE * Math.cos(polar),
    DOME_R * Math.sin(polar) * Math.cos(azimuth));
}

// One horn: tapering cylinders along the centre line, plus an accent band
// near the root. The root is buried inside the dome.
function hornEntries(spec, side, scale) {
  const root = new THREE.Vector3(...spec.pts[0]);
  const pts = spec.pts.map((p) => {
    const v = new THREE.Vector3(...p).sub(root).multiplyScalar(scale).add(root);
    v.x *= side;
    return v;
  });

  const dark = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    const dir = b.clone().sub(a);
    const len = dir.length();
    dir.normalize();
    const mid = a.clone().add(b).multiplyScalar(0.5);
    const quat = new THREE.Quaternion().setFromUnitVectors(UP, dir);
    dark.push({
      // radiusTop is the +Y end, which points toward the tip.
      geometry: new THREE.CylinderGeometry(spec.radii[i + 1], spec.radii[i], len * 1.08, 6),
      matrix: poseMatrix(mid, quat, ONE)
    });
  }

  const bandDir = pts[2].clone().sub(pts[0]).normalize();
  const bandQuat = new THREE.Quaternion().setFromUnitVectors(UP, bandDir);
  const trim = [{
    geometry: new THREE.CylinderGeometry(spec.radii[1] * 1.2, spec.radii[1] * 1.3, 0.022, 6),
    matrix: poseMatrix(pts[1], bandQuat, ONE)
  }];
  return { dark, trim };
}

function hornHelm(specName, scale) {
  const spec = HORN_SPECS[specName];
  const dark = [domeEntry()];
  const trim = [rimEntry()];
  for (const side of [-1, 1]) {
    const h = hornEntries(spec, side, scale);
    dark.push(...h.dark);
    trim.push(...h.trim);
  }
  return { dark, trim };
}

// Mohawk: a row of flat blades front to back along the top, swept back.
function crestHelm() {
  const dark = [domeEntry()];
  const N = 7;
  for (let k = 0; k < N; k++) {
    const a = (k / (N - 1)) * 2 - 1; // -1 back .. +1 front (radians)
    const normal = new THREE.Vector3(0, Math.cos(a), Math.sin(a));
    const base = new THREE.Vector3(
      0, DOME_R * DOME_Y_SCALE * Math.cos(a), DOME_R * Math.sin(a)
    ).addScaledVector(normal, -0.012);
    const dir = new THREE.Vector3(0, Math.cos(a), Math.sin(a) - 0.3);
    const h = 0.05 + 0.05 * Math.cos(a * 1.5);
    dark.push(spikeEntry(base, dir, h, 0.024, 4, 0.35));
  }
  return { dark, trim: [rimEntry()] };
}

// Crown of accent-coloured spikes round the dome plus one on top.
function spikedHelm() {
  const dark = [domeEntry()];
  const trim = [rimEntry()];
  const polar = 0.75;
  for (let k = 0; k < 6; k++) {
    const az = k * (Math.PI / 3) + Math.PI / 6;
    const normal = new THREE.Vector3(
      Math.sin(polar) * Math.sin(az), Math.cos(polar), Math.sin(polar) * Math.cos(az)
    ).normalize();
    const base = domePoint(polar, az).addScaledVector(normal, -0.010);
    const dir = normal.clone().multiplyScalar(0.75).addScaledVector(UP, 0.65);
    trim.push(spikeEntry(base, dir, 0.07, 0.016, 5));
  }
  const top = domePoint(0, 0).addScaledVector(UP, -0.010);
  trim.push(spikeEntry(top, UP, 0.085, 0.020, 5));
  return { dark, trim };
}

// Plated: dome, accent ridge front to back, studded neck guard at the back.
// The guard arc is kept narrow so the ears still come out beside it.
function platedHelm() {
  const dark = [domeEntry()];
  const guard = new THREE.CylinderGeometry(
    0.146, 0.172, 0.09, 10, 1, true, Math.PI - 0.75, 1.5);
  guard.translate(0, -0.02, 0);
  dark.push({ geometry: guard });

  const trim = [rimEntry()];
  const ridge = new THREE.TorusGeometry(DOME_R + 0.004, 0.009, 4, 12, 2.0);
  ridge.rotateZ(Math.PI / 2 - 1.0); // arc centred on +Y
  ridge.rotateY(Math.PI / 2);       // into the YZ plane
  ridge.scale(1, DOME_Y_SCALE, 1);
  trim.push({ geometry: ridge });

  for (const k of [-1, 0, 1]) {
    const theta = Math.PI + k * 0.4;
    const r = 0.157 + 0.004;
    trim.push({
      geometry: new THREE.SphereGeometry(0.009, 5, 4),
      matrix: partMatrix(r * Math.sin(theta), -0.02, r * Math.cos(theta))
    });
  }
  return { dark, trim };
}

const HELM_BUILDERS = {
  horned: (scale) => hornHelm('horned', scale),
  bull: (scale) => hornHelm('bull', scale),
  crest: () => crestHelm(),
  spiked: () => spikedHelm(),
  plated: () => platedHelm()
};

// Adds the helm (dark + trim meshes) to the head group. scaleX < 1 narrows it
// for the slender tier 0 head (which stays inside the narrowed dome).
export function addEliteHelm(head, elite, darkMat, trimMat, scaleX = 1) {
  const style = elite.helmStyle;
  const sized = style === 'horned' || style === 'bull';
  const key = `goblinElite.helm.${style}.${sized ? elite.hornSize : 'n'}`;
  const build = () => HELM_BUILDERS[style](HORN_SCALE[elite.hornSize]);

  const dark = new THREE.Mesh(
    cachedGeometry(`${key}.dark`, () => mergeGeometries(build().dark)), darkMat);
  const trim = new THREE.Mesh(
    cachedGeometry(`${key}.trim`, () => mergeGeometries(build().trim)), trimMat);
  trim.userData.noShadow = true;
  dark.scale.x = scaleX;
  trim.scale.x = scaleX;
  head.add(dark);
  head.add(trim);
}

// Two small tusks rising from the lower jaw, under the nose.
function buildTusks(len) {
  const entries = [];
  for (const side of [-1, 1]) {
    const dir = new THREE.Vector3(side * 0.18, 0.5, 0.85).normalize();
    const base = new THREE.Vector3(side * 0.040, -0.085, 0.070);
    const center = base.clone().addScaledVector(dir, len / 2);
    const quat = new THREE.Quaternion().setFromUnitVectors(UP, dir);
    entries.push({
      geometry: new THREE.ConeGeometry(0.013, len, 5),
      matrix: poseMatrix(center, quat, ONE)
    });
  }
  return mergeGeometries(entries);
}

export function addEliteTusks(head, elite, boneMat) {
  if (elite.tusks === 'none') return;
  const geo = cachedGeometry(`goblinElite.tusks.${elite.tusks}`, () =>
    buildTusks(TUSK_LENGTH[elite.tusks]));
  const mesh = new THREE.Mesh(geo, boneMat);
  mesh.userData.noShadow = true;
  head.add(mesh);
}