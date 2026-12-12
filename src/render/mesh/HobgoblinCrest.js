// ===== src/render/mesh/HobgoblinCrest.js =====
// A hobgoblin's family crest: ONE emblem worn at ONE place on the kit. The
// design, its colour and its place are rolled per soldier (see HobgoblinLook),
// so a line of hobgoblins shows many families, each soldier carrying exactly
// one badge.
//
// The emblem is PAINTED ON: a flat design is cut into small triangles and every
// vertex is projected onto the armour it sits on (a cylinder for the chest and
// belt, a sphere for a pauldron or the helmet), a hair above the surface. It
// therefore bends with the plate instead of floating over it like a sticker.
// Geometry is cached per (design, colour, place) with its colour in vertex
// colours, on one shared material.
import * as THREE from 'three';
import { cachedGeometry, cachedMaterial } from './MeshCache.js';
import { paint } from './MeshMerge.js';

const SIZE = 0.115;
const LIFT = 0.004;       // above the plate
const SUBDIVISIONS = 3;   // 4^3 = 64 triangles per source triangle

const poly = (pts) => {
  const s = new THREE.Shape();
  pts.forEach(([x, y], i) => (i ? s.lineTo(x, y) : s.moveTo(x, y)));
  s.closePath();
  return s;
};
const rect = (cx, cy, w, h, rot = 0) => {
  const c = Math.cos(rot), n = Math.sin(rot);
  return poly([[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]]
    .map(([x, y]) => [cx + x * c - y * n, cy + x * n + y * c]));
};
const circle = (cx, cy, r, n = 14) =>
  poly(Array.from({ length: n }, (_, i) => [cx + r * Math.cos(i / n * 6.2832), cy + r * Math.sin(i / n * 6.2832)]));
const ring = (r0, r1) => {
  const s = circle(0, 0, r1, 16);
  const hole = new THREE.Path();
  for (let i = 0; i < 16; i++) {
    const a = -i / 16 * 6.2832;
    i ? hole.lineTo(r0 * Math.cos(a), r0 * Math.sin(a)) : hole.moveTo(r0 * Math.cos(a), r0 * Math.sin(a));
  }
  s.holes.push(hole);
  return s;
};
const star = (n, ro, ri) => poly(Array.from({ length: n * 2 }, (_, i) => {
  const a = i / (n * 2) * 6.2832 + 1.5708, r = i % 2 ? ri : ro;
  return [r * Math.cos(a), r * Math.sin(a)];
}));
const crescent = () => {
  const pts = [];
  for (let i = 0; i <= 10; i++) { const a = 1.2 + i / 10 * (6.2832 - 2.4); pts.push([0.5 * Math.cos(a), 0.5 * Math.sin(a)]); }
  for (let i = 10; i >= 0; i--) { const a = 1.3 + i / 10 * (6.2832 - 2.6); pts.push([0.18 + 0.4 * Math.cos(a), 0.4 * Math.sin(a)]); }
  return poly(pts);
};

export const CREST_DESIGNS = [
  () => [poly([[-0.5, -0.15], [0, 0.35], [0.5, -0.15], [0.5, -0.45], [0, 0.05], [-0.5, -0.45]])],   // chevron
  () => [rect(0, 0, 0.22, 1), rect(0, 0, 1, 0.22)],                                                  // cross
  () => [poly([[0, 0.5], [0.4, 0], [0, -0.5], [-0.4, 0]])],                                          // diamond
  () => [ring(0.3, 0.5)],                                                                            // ring
  () => [rect(-0.33, 0, 0.2, 1), rect(0, 0, 0.2, 1), rect(0.33, 0, 0.2, 1)],                          // three bars
  () => [crescent()],                                                                                // crescent
  () => [poly([[0, 0.5], [0.5, -0.4], [-0.5, -0.4]])],                                               // triangle
  () => [star(4, 0.5, 0.15)],                                                                        // four-point star
  () => [rect(0, 0, 0.2, 1.1, 0.785), rect(0, 0, 0.2, 1.1, -0.785)],                                 // saltire
  () => [poly([[0, 0.55], [0.3, 0.1], [0.12, 0.1], [0.12, -0.5], [-0.12, -0.5], [-0.12, 0.1], [-0.3, 0.1]])], // arrow
  () => [circle(0, -0.12, 0.26), circle(-0.3, 0.26, 0.13), circle(0, 0.38, 0.13), circle(0.3, 0.26, 0.13)],   // paw
  () => [rect(0, 0.32, 1, 0.26), rect(0, -0.08, 0.26, 0.8)],                                         // hammer / T
  () => [poly([[0, 0.5], [0.25, 0.22], [0, -0.06], [-0.25, 0.22]]), poly([[0, 0.06], [0.25, -0.22], [0, -0.5], [-0.25, -0.22]])], // two lozenges
  () => [star(6, 0.5, 0.26)],                                                                        // six-point star
  () => [poly([[-0.5, 0.5], [-0.2, 0.5], [0, 0], [0.2, 0.5], [0.5, 0.5], [0.15, -0.5], [-0.15, -0.5]])], // horned fork
  () => [rect(-0.25, 0, 0.5, 1), circle(0.25, 0, 0.25)]                                              // half and disc
];

// Colours that cannot be mistaken for either team's red or blue.
export const CREST_COLOURS = [0xe0c040, 0xece4d0, 0xb87a30, 0x39a9a0, 0x9a62b8, 0xa8b840];

// Where it is worn. Surfaces are in the frame of their parent: 'pivot' is the
// tilted chest (follows the slouch), 'body' is body space.
//   cyl: around the Y axis, `phi` is the angle from the front (+Z), y0 the height.
//   sph: on a sphere (centre, radius), facing `dir`, y0 above its equator line.
// `size` scales the design to the plate it sits on.
const PLACES = [
  { parent: 'pivot', kind: 'cyl', phi: 0, y0: 0.17, size: 1 },            // chest, centre
  { parent: 'pivot', kind: 'cyl', phi: -0.5, y0: 0.235, size: 0.72 },     // chest, upper left
  { parent: 'pivot', kind: 'cyl', phi: 0.5, y0: 0.235, size: 0.72 },      // chest, upper right
  { parent: 'pivot', kind: 'cyl', phi: Math.PI, y0: 0.17, size: 1 },      // back
  { parent: 'pivot', kind: 'sph', side: -1, size: 0.62 },                 // left pauldron
  { parent: 'pivot', kind: 'sph', side: 1, size: 0.62 },                  // right pauldron
  { parent: 'body', kind: 'helm', side: -1, size: 0.62 },                 // helmet, left
  { parent: 'body', kind: 'helm', side: 1, size: 0.62 },                  // helmet, right
  { parent: 'body', kind: 'belt', phi: 0, size: 0.46 }                    // belt, front
];
export const CREST_PLACE_COUNT = PLACES.length;

// Wearer measurements the crest needs (see HobgoblinBodyBuilder).
function radiusAt(profile, y) {
  for (let i = 0; i < profile.length - 1; i++) {
    const a = profile[i], b = profile[i + 1];
    if (b.y < y || a.y > y || b.y - a.y <= 0) continue;
    return a.x + (b.x - a.x) * ((y - a.y) / (b.y - a.y));
  }
  return profile[profile.length - 2].x;
}

// Splits every triangle of a non-indexed position array into four, `n` times.
function subdivide(pos, n) {
  let p = pos;
  for (let pass = 0; pass < n; pass++) {
    const out = new Float32Array(p.length * 4);
    let o = 0;
    for (let i = 0; i < p.length; i += 9) {
      const a = [p[i], p[i + 1], p[i + 2]], b = [p[i + 3], p[i + 4], p[i + 5]], c = [p[i + 6], p[i + 7], p[i + 8]];
      const m = (u, v) => [(u[0] + v[0]) / 2, (u[1] + v[1]) / 2, (u[2] + v[2]) / 2];
      const ab = m(a, b), bc = m(b, c), ca = m(c, a);
      for (const t of [[a, ab, ca], [ab, b, bc], [ca, bc, c], [ab, bc, ca]]) {
        for (const v of t) { out[o++] = v[0]; out[o++] = v[1]; out[o++] = v[2]; }
      }
    }
    p = out;
  }
  return p;
}

// Maps a design point (u right, v up, in metres) onto the plate.
function surfaceMapper(place, ctx) {
  const lift = LIFT;
  if (place.kind === 'cyl' || place.kind === 'belt') {
    const belt = place.kind === 'belt';
    return (u, v) => {
      const y = (belt ? ctx.beltY : place.y0) + v;
      const r = (belt ? ctx.beltRadius : radiusAt(ctx.upperProfile, y) + ctx.pad) + lift;
      const th = place.phi + u / r;
      return [r * Math.sin(th), y, r * Math.cos(th)];
    };
  }
  // Sphere: pauldron (pivot) or helmet (body).
  const helm = place.kind === 'helm';
  const c = helm
    ? new THREE.Vector3(0, ctx.headY, ctx.headZ)
    : new THREE.Vector3(place.side * (ctx.pauldronX + 0.012), ctx.pauldronY + 0.01, 0);
  const r = (helm ? ctx.headRadius + 0.022 : ctx.pauldronRadius) + lift;
  const d = new THREE.Vector3(place.side, 0, 0);
  const up = new THREE.Vector3(0, 1, 0);
  const right = new THREE.Vector3().crossVectors(up, d);
  const raise = helm ? 0.055 : 0;   // keep a helmet badge above the rim
  return (u, v) => {
    const a = u / r, b = (v + raise) / r;
    const dir = d.clone().multiplyScalar(Math.cos(a) * Math.cos(b))
      .addScaledVector(right, Math.sin(a) * Math.cos(b))
      .addScaledVector(up, Math.sin(b));
    return [c.x + dir.x * r, c.y + dir.y * r, c.z + dir.z * r];
  };
}

function crestGeometry(look, ctx) {
  const key = `hobgoblin.crest.${look.crestDesign}.${look.crestColour}.${look.crestPlace}`;
  return cachedGeometry(key, () => {
    const place = PLACES[look.crestPlace];
    const flat = new THREE.ShapeGeometry(CREST_DESIGNS[look.crestDesign](), 6).toNonIndexed();
    const pos = subdivide(flat.attributes.position.array, SUBDIVISIONS);
    flat.dispose();
    const map = surfaceMapper(place, ctx);
    const k = SIZE * place.size;
    const out = new Float32Array(pos.length);
    for (let i = 0; i < pos.length; i += 3) {
      const p = map(pos[i] * k, pos[i + 1] * k);
      out[i] = p[0]; out[i + 1] = p[1]; out[i + 2] = p[2];
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(out, 3));
    g.computeVertexNormals();
    return paint(g, CREST_COLOURS[look.crestColour]);
  });
}

function crestMaterial() {
  return cachedMaterial('hobgoblin.crestMat', () =>
    new THREE.MeshLambertMaterial({
      vertexColors: true, side: THREE.DoubleSide,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2
    }));
}

// Returns { mesh, parent } for the soldier's crest. `ctx` carries the wearer's
// measurements: headY, headZ, headRadius, beltY, beltRadius, upperProfile,
// pad, pauldronX, pauldronY, pauldronRadius. The mesh sits at the origin of
// its parent frame; its vertices already lie on the plate.
export function createHobgoblinCrest(look, ctx) {
  const mesh = new THREE.Mesh(crestGeometry(look, ctx), crestMaterial());
  mesh.userData.noShadow = true;
  const place = PLACES[look.crestPlace];
  return { mesh, parent: place.parent, onHead: place.kind === 'helm' };
}
