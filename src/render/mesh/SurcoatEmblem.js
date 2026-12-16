// ===== src/render/mesh/SurcoatEmblem.js =====
// The surcoat's emblems, PAINTED on the cloth: blue wears a white castle, red two
// white crossed swords. Each is built flat (+Z faces out) from finely divided
// thin boxes, then every vertex is wrapped onto the coat's own surface, a few
// millimetres proud, so it reads as a print on the fabric, never a plate that
// floats off it (and a belt or sash simply lies over it).
import * as THREE from 'three';
import { mergeGeometries, partMatrix } from './MeshMerge.js';

const D = 0.004;          // emblem thickness
const LIFT = 0.003;       // above the cloth, clears the chord sag of the lathe

// Subdivided so a wide piece can bend round the body.
const box = (w, h, x, y, rz = 0, d = D) => ({
  geometry: new THREE.BoxGeometry(w, h, d, Math.max(1, Math.ceil(w / 0.012)), Math.max(1, Math.ceil(h / 0.012)), 1),
  matrix: partMatrix(x, y, 0, 0, 0, rz)
});

function castleBoxes() {
  const white = [
    box(0.100, 0.042, 0, -0.019),                       // wall
    box(0.030, 0.078, -0.037, 0.0),                     // left tower
    box(0.030, 0.078, 0.037, 0.0),                      // right tower
    box(0.034, 0.100, 0, 0.011)                         // keep
  ];
  const merlon = (x, y) => box(0.010, 0.014, x, y);
  for (const tx of [-0.037, 0.037]) white.push(merlon(tx - 0.009, 0.045), merlon(tx + 0.009, 0.045));
  white.push(merlon(-0.010, 0.068), merlon(0.010, 0.068));
  white.push(merlon(-0.045, -0.034), merlon(0.045, -0.034));
  return { white, gate: [box(0.018, 0.028, 0, -0.026, 0, D + 0.002)] };
}

function swordsBoxes() {
  const white = [];
  for (const s of [-1, 1]) {
    const rz = s * 0.62;
    const at = (w, h, along) => box(w, h, -Math.sin(rz) * along, Math.cos(rz) * along, rz);
    white.push(at(0.011, 0.118, 0.012), at(0.044, 0.008, -0.036), at(0.016, 0.016, -0.060));
  }
  return { white, gate: [] };
}

// kind: 'castle' | 'swords'; part: 'white' | 'gate'.
// surface(Y, a) -> coat radius at height Y and angle a (atan2(x, z) of the
// coat's lathe); cy: emblem centre height; scale: emblem size; back: paint it
// on the back instead of the chest.
export function emblemGeometry(kind, part, surface, cy, scale = 1, back = false) {
  const parts = (kind === 'swords' ? swordsBoxes() : castleBoxes())[part];
  const g = mergeGeometries(parts);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i) * scale, y = p.getY(i) * scale, z = p.getZ(i) * scale;
    const Y = cy + y;
    // Angle round the body; on the back it runs the other way so the emblem
    // still reads the right way round from behind.
    const r0 = surface(Y, back ? Math.PI : 0);
    const th = (back ? -x : x) / r0;
    const a = back ? Math.PI - th : th;
    const r = surface(Y, a) + LIFT + (z + D * scale * 0.5);
    p.setXYZ(i, r * Math.sin(a), Y, r * Math.cos(a));
  }
  g.computeVertexNormals();
  return g;
}
