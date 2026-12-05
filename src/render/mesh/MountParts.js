// ===== src/render/mesh/MountParts.js =====
// Shared build helpers for the mount builders (HorseBuilder, BeastMountBuilder).
//
// Mounts are built as ONE vertex-coloured static mesh (via
// mergeColoredGeometries) plus four leg pivots, each a single vertex-coloured
// mesh. That allows per-part colour (hooves, dark lower legs, amber eyes,
// bone tusks) and per-vertex countershading (darker back, lighter belly)
// without adding draw calls.
//
// All helpers here are BUILD-time only. Geometries passed in are fresh,
// uncached geometries, because paint() / shadedPart() mutate them.
import * as THREE from 'three';
import { paint, partMatrix, poseMatrix } from './MeshMerge.js';

// A flat-coloured merge entry.
export function colored(geometry, hex, matrix) {
  return { geometry: paint(geometry, hex), matrix };
}

// Position + XYZ Euler rotation + non-uniform scale (scale applies in the
// geometry's local frame, before the rotation). Used for ellipsoids
// (SphereGeometry(1, ...)) and for flattened tapered cylinders.
export function scaledMatrix(x, y, z, sx, sy, sz, rx = 0, ry = 0, rz = 0) {
  return poseMatrix(
    new THREE.Vector3(x, y, z),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)),
    new THREE.Vector3(sx, sy, sz)
  );
}

// Countershaded entry: the pose is baked into the geometry first, then every
// vertex is coloured by its world-space normal. Upward-facing surfaces blend
// toward `topHex`, downward-facing toward `bellyHex`, the rest stay `sideHex`.
// Returns a merge entry with no matrix (already baked).
export function shadedPart(geometry, matrix, topHex, sideHex, bellyHex) {
  if (matrix) geometry.applyMatrix4(matrix);
  geometry.deleteAttribute('uv');
  if (!geometry.attributes.normal) geometry.computeVertexNormals();

  const top = new THREE.Color(topHex);
  const side = new THREE.Color(sideHex);
  const belly = new THREE.Color(bellyHex);
  const c = new THREE.Color();
  const n = geometry.attributes.normal;
  const count = n.count;
  const colors = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const ny = n.getY(i);
    if (ny >= 0) c.copy(side).lerp(top, Math.min(1, ny * 1.2));
    else c.copy(side).lerp(belly, Math.min(1, -ny * 1.6));
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return { geometry };
}

// Seeded RNG (mulberry32) for per-individual looks. seed undefined/null gives
// a random look (icons, thumbnails). `salt` decorrelates horse / beast / hound
// rolls made from the same soldier id.
export function mountRng(seed, salt = 0) {
  let a = (seed === undefined || seed === null)
    ? (Math.random() * 4294967296) >>> 0
    : (Math.imul((seed | 0) ^ 0x9e3779b9, 0x85ebca6b) + Math.imul(salt | 0, 0xc2b2ae35)) >>> 0;
  const next = () => {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  next(); // burn the first draw: sequential ids correlate on it
  return next;
}

// Index picked with the given relative weights.
export function weightedIndex(r, weights) {
  let total = 0;
  for (const w of weights) total += w;
  let x = r() * total;
  for (let i = 0; i < weights.length; i++) {
    x -= weights[i];
    if (x < 0) return i;
  }
  return weights.length - 1;
}

// Unit direction a +Y-pointing part ends up facing after Euler(rx, 0, rz)
// (XYZ order, as partMatrix builds it).
export function dirOf(rx, rz) {
  return [
    -Math.sin(rz),
    Math.cos(rz) * Math.cos(rx),
    Math.cos(rz) * Math.sin(rx)
  ];
}

// Pushes a tapered cylinder whose BASE centre sits at `base` and which grows
// `len` along the direction given by (rx, rz). Returns the TIP centre so
// segments can be chained into a curve (tusks, horns, tails).
export function addTaper(list, base, len, rBase, rTip, seg, rx, rz, hex) {
  const d = dirOf(rx, rz);
  list.push({
    geometry: paint(new THREE.CylinderGeometry(rTip, rBase, len, seg), hex),
    matrix: partMatrix(
      base[0] + d[0] * len / 2,
      base[1] + d[1] * len / 2,
      base[2] + d[2] * len / 2,
      rx, 0, rz
    )
  });
  return [base[0] + d[0] * len, base[1] + d[1] * len, base[2] + d[2] * len];
}