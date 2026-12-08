// ===== src/render/mesh/DwarfBeard.js =====
// Big dwarf beard: full chin beard, moustache, sideburns, two braids.
// Coordinates are relative to the head centre, +Z is the face; RaceBodies
// stretches the mesh by the dwarf head scale afterwards.
//
// The dwarf chest is far deeper than the head, so everything below the chin is
// draped: pushed forward until it lies ON the armour instead of inside it.
import * as THREE from 'three';
import { cachedGeometry } from './MeshCache.js';
import { mergeGeometries, partMatrix } from './MeshMerge.js';
import { humanTorsoRadiusAt } from './HumanLook.js';
import { HUMAN_BLOCKY_FACE_SCALE_X } from './BlockyHead.js';
import { DWARF_OFFICER_CHEST } from './OfficerInsignia.js';
import { profileRadius } from './OfficerSash.js';

const HEAD_Y = 1.02;
const DRAPE_FROM = 0.975;       // body height where the beard leaves the face
const DRAPE_FULL = 0.91;        // below this it rests on the chest
const BEARD_BACK_Z = 0.135;     // head space: the beard's mid-plane before draping

// Half width and half depth of the dwarf's armoured chest at body height y.
function chestAt(y, look, officer) {
  if (officer) {
    const r = profileRadius(DWARF_OFFICER_CHEST.profile, y);
    // + the sash / centre ridge standing off the plate
    return { x: r * 1.02, z: r * DWARF_OFFICER_CHEST.depth + 0.026 };
  }
  const r = humanTorsoRadiusAt(Math.min(y, 0.86)) + 0.02;   // breastplate
  return { x: r * look.torso, z: r * look.depth };
}

// Moves a chin-part vertex forward onto the chest.
function drape(geometry, look, officer) {
  const p = geometry.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const y = HEAD_Y + p.getY(i);
    const t = THREE.MathUtils.smoothstep(DRAPE_FROM - y, 0, DRAPE_FROM - DRAPE_FULL);
    if (t <= 0) continue;
    const chest = chestAt(y, look, officer);
    const u = Math.min(0.9, Math.abs(p.getX(i) * look.head) / chest.x);
    const front = chest.z * Math.sqrt(1 - u * u);
    // Mid-plane just under the surface: the beard lies flat, its front clear.
    const push = Math.max(0, front - 0.015 - BEARD_BACK_Z * look.head);
    p.setZ(i, p.getZ(i) + t * push / look.head);
  }
  geometry.computeVertexNormals();
  return geometry;
}

function ellipsoid(rx, ry, rz, w = 8, h = 6) {
  const g = new THREE.SphereGeometry(1, w, h);
  g.scale(rx, ry, rz);
  return g;
}

function part(geometry, x, y, z, rx = 0) {
  return { geometry, matrix: partMatrix(x, y, z, rx, 0, 0) };
}

// A part baked into head space, so it can be draped vertex by vertex.
function chinPart(geometry, x, y, z, rx = 0) {
  geometry.applyMatrix4(partMatrix(x, y, z, rx, 0, 0));
  return geometry;
}

// masked: under a full-face helm only the part hanging below it exists.
function build(masked, look, officer) {
  const braid = (x) => chinPart(ellipsoid(0.028, 0.09, 0.028, 8, 8), x, -0.34, 0.17, -0.1);
  const bib = masked
    ? chinPart(ellipsoid(0.115, 0.1, 0.065, 10, 8), 0, -0.275, 0.145, -0.08)
    : chinPart(ellipsoid(0.125, 0.175, 0.075, 12, 12), 0, -0.15, 0.135, -0.08);
  const entries = [bib, braid(0.06), braid(-0.06)]
    .map((g) => ({ geometry: drape(g, look, officer) }));
  if (!masked) {
    entries.push(
      part(ellipsoid(0.105, 0.032, 0.045), 0, -0.072, 0.18),
      part(ellipsoid(0.04, 0.09, 0.09), 0.125, -0.07, 0.05),
      part(ellipsoid(0.04, 0.09, 0.09), -0.125, -0.07, 0.05)
    );
  }
  return mergeGeometries(entries);
}

// look: RACE_LOOKS.dwarf. blocky: the narrower tier 0 face.
export function dwarfBeardGeometry(look, blocky, masked, officer) {
  return cachedGeometry(`race.dwarf.beard.${blocky}.${masked}.${officer}`, () => {
    const g = build(masked, look, officer);
    if (blocky) g.scale(HUMAN_BLOCKY_FACE_SCALE_X, 1, 1);
    return g;
  });
}
