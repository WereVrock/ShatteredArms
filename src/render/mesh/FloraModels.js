import * as THREE from 'three';
import { hash2 } from '../../sim/TerrainNoise.js';
import { MergedMesh } from '../camp/CampGeometry.js';

// Shared low-poly shapes of the battlefield vegetation and boulders. All carry
// vertex colours (shading baked in); instance colours supply the biome hue.

// Pushes vertices in and out by position, so shared corners stay closed.
function roughen(geo, amount, seed) {
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const k = 1 + (hash2(Math.round(x * 97 + y * 13), Math.round(z * 89 - y * 31), seed) - 0.5) * amount;
    pos.setXYZ(i, x * k, y * k, z * k);
  }
  return geo;
}

// Grey vertex colours rising from `low` at the bottom to `high` at the top.
function shadeByHeight(geo, low, high, speckle, seed) {
  const pos = geo.attributes.position;
  geo.computeBoundingBox();
  const { min, max } = geo.boundingBox;
  const colors = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const f = (pos.getY(i) - min.y) / Math.max(1e-6, max.y - min.y);
    const face = hash2(Math.floor(i / 3), seed, 77) - 0.5;
    const g = low + (high - low) * f + face * speckle;
    colors[i * 3] = colors[i * 3 + 1] = colors[i * 3 + 2] = g;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geo;
}

function merge(parts) {
  const pos = [];
  for (const g of parts) {
    const flat = g.index ? g.toNonIndexed() : g;
    pos.push(...flat.attributes.position.array);
    if (flat !== g) flat.dispose();
    g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.computeVertexNormals();
  return out;
}

function blob(r, x, y, z, seed, detail = 0) {
  return roughen(new THREE.IcosahedronGeometry(r, detail), 0.42, seed).translate(x, y, z);
}

// Leaf crown of radius ~1: a core with smaller clumps breaking the outline.
// `lobes` side clumps sit `reach` out; `tops` extra clumps crown it.
export function buildCrownGeometry(seed = 5, { lobes = 4, reach = 0.66, tops = 1, stretch = null } = {}) {
  const parts = [blob(0.86, 0, 0, 0, seed)];
  for (let i = 0; i < lobes; i++) {
    const a = (i / lobes) * Math.PI * 2 + hash2(i, seed, 3) * 1.2;
    parts.push(blob(0.42 + hash2(i, seed, 4) * 0.16, Math.cos(a) * reach,
      -0.28 + hash2(i, seed, 5) * 0.72, Math.sin(a) * reach, seed + i + 1));
  }
  parts.push(blob(0.46, 0.12, 0.7, -0.08, seed + 9));
  for (let i = 1; i < tops; i++) {
    const a = hash2(i, seed, 8) * Math.PI * 2;
    parts.push(blob(0.4, Math.cos(a) * 0.3, 0.95 + i * 0.12, Math.sin(a) * 0.3, seed + 20 + i));
  }
  const geo = shadeByHeight(merge(parts), 0.58, 1.22, 0.16, seed);
  if (stretch) geo.scale(stretch[0], stretch[1], stretch[2]);
  return geo;
}

// Close-up (tier 0) crown: the same silhouette as buildCrownGeometry, but every
// mass is a finer (80-triangle) blob and a ring of small leaf clumps breaks the
// outline, so the crown reads as foliage and not as a few chunky lumps.
export function buildCrownGeometryT0(seed = 5, { lobes = 4, reach = 0.66, tops = 1, stretch = null } = {}) {
  const parts = [blob(0.86, 0, 0, 0, seed, 1)];
  for (let i = 0; i < lobes; i++) {
    const a = (i / lobes) * Math.PI * 2 + hash2(i, seed, 3) * 1.2;
    parts.push(blob(0.42 + hash2(i, seed, 4) * 0.16, Math.cos(a) * reach,
      -0.28 + hash2(i, seed, 5) * 0.72, Math.sin(a) * reach, seed + i + 1, 1));
  }
  parts.push(blob(0.46, 0.12, 0.7, -0.08, seed + 9, 1));
  for (let i = 1; i < tops; i++) {
    const a = hash2(i, seed, 8) * Math.PI * 2;
    parts.push(blob(0.4, Math.cos(a) * 0.3, 0.95 + i * 0.12, Math.sin(a) * 0.3, seed + 20 + i, 1));
  }
  const clumps = 12 + lobes * 2;
  for (let i = 0; i < clumps; i++) {
    const a = hash2(i, seed, 31) * Math.PI * 2;
    const el = (hash2(i, seed, 32) - 0.35) * 1.6;
    const R = 0.8 + reach * 0.25 + hash2(i, seed, 33) * 0.3;
    parts.push(blob(0.17 + hash2(i, seed, 34) * 0.12,
      Math.cos(a) * Math.cos(el) * R, Math.sin(el) * R * 0.9, Math.sin(a) * Math.cos(el) * R,
      seed + 40 + i, 0));
  }
  const geo = shadeByHeight(merge(parts), 0.58, 1.22, 0.16, seed);
  if (stretch) geo.scale(stretch[0], stretch[1], stretch[2]);
  return geo;
}

// Close-up trunk: more sides and height rings, a flared root and bark wobble.
// Same size and origin (base at y = 0) as the plain CylinderGeometry it replaces.
export function buildTrunkGeometryT0(rTop, rBot, h, radial = 10, seed = 7) {
  const g = new THREE.CylinderGeometry(rTop, rBot, h, radial, 4);
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const f = (pos.getY(i) + h / 2) / h;
    const flare = 1 + Math.pow(1 - f, 4) * 1.1;
    pos.setXYZ(i, pos.getX(i) * flare, pos.getY(i), pos.getZ(i) * flare);
  }
  roughen(g, 0.16, seed);
  g.translate(0, h / 2, 0);
  g.computeVertexNormals();
  return g;
}

// Far-LOD stand-in for buildCrownGeometry: ONE roughened 20-triangle blob of the
// same overall size, shade and stretch (the full crown is 140-240 triangles).
export function buildCrownFarGeometry(seed = 5, { reach = 0.66, stretch = null } = {}) {
  const r = 0.9 + reach * 0.3;
  const geo = shadeByHeight(merge([blob(r, 0, 0.08, 0, seed)]), 0.58, 1.22, 0.16, seed);
  if (stretch) geo.scale(stretch[0], stretch[1], stretch[2]);
  return geo;
}

// Crown shapes of the standard broadleaf: round, broad, tall oval, then a flat
// umbrella, a narrow column and a ragged lumpy one.
export const STANDARD_CROWNS = [
  { seed: 5 },
  { seed: 41, lobes: 5, reach: 0.78 },
  { seed: 73, lobes: 3, reach: 0.55, tops: 3 },
  { seed: 97, lobes: 6, reach: 0.9, stretch: [1.15, 0.62, 1.15] },
  { seed: 109, lobes: 3, reach: 0.4, tops: 4, stretch: [0.72, 1.35, 0.72] },
  { seed: 131, lobes: 7, reach: 0.82, tops: 2, stretch: [1.0, 0.85, 1.0] }
];

export const BUSH_VARIANTS = 3;

// Bush standing on y=0, about 1 wide and 1 high. Variant 1 is a low, wide
// clump, variant 2 an upright one.
export function buildBushGeometry(variant = 0) {
  let parts;
  if (variant === 1) {
    parts = [
      blob(0.6, 0, 0.32, 0, 141),
      blob(0.46, 0.62, 0.22, -0.1, 142),
      blob(0.44, -0.6, 0.2, 0.15, 143),
      blob(0.4, 0.15, 0.2, 0.62, 144),
      blob(0.38, -0.2, 0.18, -0.6, 145)
    ];
  } else if (variant === 2) {
    parts = [
      blob(0.55, 0, 0.42, 0, 151),
      blob(0.42, 0.1, 0.92, 0.05, 152),
      blob(0.4, 0.42, 0.3, -0.25, 153),
      blob(0.36, -0.38, 0.32, 0.22, 154),
      blob(0.28, -0.05, 1.28, -0.05, 155)
    ];
  } else {
    parts = [
      blob(0.72, 0, 0.45, 0, 131),
      blob(0.5, 0.55, 0.28, 0.2, 132),
      blob(0.46, -0.45, 0.26, 0.4, 133),
      blob(0.42, -0.1, 0.24, -0.58, 134)
    ];
  }
  return shadeByHeight(merge(parts), 0.55, 1.25, 0.2, 131 + variant * 10);
}

export const BOULDER_VARIANTS = 5;

// Variants 0-2: rounded boulders with a sheared top. 3: a flat slab. 4: a
// tall, leaning shard. All keep the squat base at y = -0.45.
export function buildBoulderGeometry(variant) {
  const seed = 201 + variant * 19;
  const geo = roughen(new THREE.IcosahedronGeometry(1, 1), 0.5, seed);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);
    if (variant === 3) {
      // Slab: wide, low and tilted, with a crisp flat face.
      y = Math.min(y * 0.55 + x * 0.12, 0.3 + z * 0.08);
      x *= 1.18;
    } else if (variant === 4) {
      // Shard: narrow, tapering to a crooked point.
      const f = Math.max(0, (y + 0.45) / 1.45);
      x = x * (1 - f * 0.55) * 0.82 + f * 0.25;
      z *= 1 - f * 0.4;
      y = y * 1.1;
    } else {
      // A flat sheared top on one side.
      y = Math.min(y, 0.62 + x * (variant - 1) * 0.35);
    }
    if (y < -0.45) y = -0.45 + (y + 0.45) * 0.25;
    pos.setXYZ(i, x, y, z);
  }
  geo.computeVertexNormals();
  return shadeByHeight(geo, 0.62, 1.12, 0.2, seed);
}

// One skirt of a pine from y=0 to `height`: a notched, drooping rim.
export function buildPineTierGeometry(radius, height, seed, sides = 11) {
  const SIDES = sides;
  const pos = [];
  const col = [];
  const rim = [];
  for (let i = 0; i < SIDES; i++) {
    const a = (i / SIDES) * Math.PI * 2;
    const tip = i % 2 === 0;
    const r = radius * ((tip ? 1.06 : 0.68) + (hash2(i, seed, 5) - 0.5) * 0.2);
    const y = (tip ? -0.12 : 0.22) + (hash2(i, seed, 6) - 0.5) * 0.18;
    rim.push([Math.cos(a) * r, y, Math.sin(a) * r]);
  }
  for (let i = 0; i < SIDES; i++) {
    const a = rim[i], b = rim[(i + 1) % SIDES];
    const face = 0.92 + (hash2(i, seed, 7) - 0.5) * 0.3;
    for (const [p, g] of [[a, 0.68], [[0, height, 0], 1.28], [b, 0.68]]) {
      pos.push(p[0], p[1], p[2]);
      col.push(g * face, g * face, g * face);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.computeVertexNormals();
  return geo;
}

// Palm shapes: lean of the trunk (fraction of height), frond count and reach.
export const PALM_STYLES = [
  { lean: 0.13, fronds: 8, reach: 1.65, nuts: 1 },
  { lean: 0.24, fronds: 9, reach: 1.5, nuts: 3 },
  { lean: 0.05, fronds: 7, reach: 1.8, nuts: 0 }
];

// Leaning, ringed trunk with drooping fronds. Base at y=0.
export function buildPalmGeometry(height, crownRadius, style = PALM_STYLES[0]) {
  const mm = new MergedMesh();
  const SEGMENTS = 5;
  const lean = height * style.lean;
  const at = (f) => [lean * f * f, height * f, 0];
  for (let i = 0; i < SEGMENTS; i++) {
    const r = 0.2 - i * 0.022;
    mm.strut(at(i / SEGMENTS), at((i + 1) / SEGMENTS), r, i % 2 ? 0x7a6040 : 0x64492c, 6, r * 0.78);
  }
  const geo = mm.build();
  geo.material.dispose();

  const pos = Array.from(geo.geometry.attributes.position.array);
  const col = Array.from(geo.geometry.attributes.color.array);
  geo.geometry.dispose();

  const top = at(1);
  const leaf = new THREE.Color();
  const tri = (a, b, c, color) => {
    for (const p of [a, b, c]) {
      pos.push(p[0], p[1], p[2]);
      col.push(color.r, color.g, color.b);
    }
  };
  const FRONDS = style.fronds;
  const reach = crownRadius * style.reach;
  for (let i = 0; i < FRONDS; i++) {
    const a = (i / FRONDS) * Math.PI * 2 + hash2(i, 3, 211) * 0.4;
    const dx = Math.cos(a), dz = Math.sin(a);
    const lift = 0.25 + hash2(i, 4, 211) * 0.55;
    const point = (f, side, sag) => {
      const w = side * 0.34 * Math.sin(Math.PI * Math.min(0.92, f * 0.85 + 0.1));
      return [
        top[0] + dx * reach * f - dz * w,
        top[1] + lift * Math.sin(Math.PI * f * 0.85) - f * f * 0.85 - sag,
        top[2] + dz * reach * f + dx * w
      ];
    };
    leaf.set(i % 2 ? 0x4f7d2c : 0x6a9636);
    const STEPS = 4;
    for (let k = 0; k < STEPS; k++) {
      const f0 = k / STEPS, f1 = (k + 1) / STEPS;
      for (const side of [-1, 1]) {
        const m0 = point(f0, 0, 0), m1 = point(f1, 0, 0);
        const e0 = point(f0, side, 0.12);
        // Notched edge: the outer tip sits short of the next rib.
        const e1 = point((f0 + f1) / 2 + 0.06, side, 0.18);
        tri(m0, e0, e1, leaf);
        tri(m0, e1, m1, leaf);
      }
    }
  }
  // Heart of the crown, then coconuts hanging under it.
  const ball = (r, x, y, z, hex) => {
    const g = new THREE.IcosahedronGeometry(r, 0).translate(x, y, z);
    const flat = g.index ? g.toNonIndexed() : g;
    const hp = flat.attributes.position.array;
    leaf.set(hex);
    for (let v = 0; v < hp.length; v += 3) {
      pos.push(hp[v], hp[v + 1], hp[v + 2]);
      col.push(leaf.r, leaf.g, leaf.b);
    }
    if (flat !== g) flat.dispose();
    g.dispose();
  };
  ball(0.24, top[0], top[1] - 0.06, top[2], 0x4a3a1e);
  for (let i = 0; i < style.nuts; i++) {
    const a = (i / Math.max(1, style.nuts)) * Math.PI * 2 + 0.7;
    ball(0.11, top[0] + Math.cos(a) * 0.17, top[1] - 0.26, top[2] + Math.sin(a) * 0.17, 0x5a4a22);
  }

  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  out.computeVertexNormals();
  return out;
}

function seededRng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Dead tree shapes: limb length, base radius, branching depth and how far
// the stem leans. 3 is a thick broken snag, 4 a tall leaning skeleton.
export const DEAD_TREE_STYLES = [
  { len: 2.4, r: 0.26, depth: 3, lean: 0.2 },
  { len: 2.4, r: 0.26, depth: 3, lean: 0.2 },
  { len: 2.4, r: 0.26, depth: 3, lean: 0.2 },
  { len: 1.7, r: 0.34, depth: 2, lean: 0.1, snag: true },
  { len: 2.9, r: 0.24, depth: 3, lean: 0.55 }
];

// Recursive dead tree (the campaign screen's skeleton), base at y = 0.
// `hi` (tier 0): round 8-sided limbs and two small twigs on every limb tip,
// drawn from their own rng so the main skeleton stays exactly the same.
export function buildDeadTreeGeometry(variant, hi = false) {
  const style = DEAD_TREE_STYLES[variant % DEAD_TREE_STYLES.length];
  const mm = new MergedMesh();
  const rng = seededRng((0xD00D + variant * 7919) >>> 0);
  const rngTwig = seededRng((0xBEEF + variant * 104729) >>> 0);
  const limb = (from, dir, len, r, depth) => {
    const to = [from[0] + dir[0] * len, from[1] + dir[1] * len, from[2] + dir[2] * len];
    // Each limb ends a bit inside its children, so joints never show a gap.
    mm.strut(from, to, r, 0x2e2822, hi ? 8 : 5, r * 0.6);
    if (hi && depth <= 1) {
      for (let t = 0; t < 2; t++) {
        const f = 0.4 + 0.25 * t;
        const p = [from[0] + (to[0] - from[0]) * f, from[1] + (to[1] - from[1]) * f, from[2] + (to[2] - from[2]) * f];
        const d = [dir[0] + (rngTwig() - 0.5) * 1.8, dir[1] * 0.6 + 0.35, dir[2] + (rngTwig() - 0.5) * 1.8];
        const dl = Math.hypot(d[0], d[1], d[2]) || 1;
        const tl = len * 0.5;
        mm.strut(p, [p[0] + d[0] / dl * tl, p[1] + d[1] / dl * tl, p[2] + d[2] / dl * tl],
          r * 0.5, 0x2e2822, 5, r * 0.12);
      }
    }
    if (depth <= 0) return;
    const n = depth > 1 ? 2 : (rng() < 0.5 ? 1 : 2);
    for (let i = 0; i < n; i++) {
      const d = [dir[0] + (rng() - 0.5) * 1.2, dir[1] * 0.8 + 0.25, dir[2] + (rng() - 0.5) * 1.2];
      const l = Math.hypot(d[0], d[1], d[2]) || 1;
      const back = r * 0.3;
      const start = [to[0] - dir[0] * back, to[1] - dir[1] * back, to[2] - dir[2] * back];
      limb(start, [d[0] / l, d[1] / l, d[2] / l], len * 0.72, r * 0.62, depth - 1);
    }
  };
  // The stem starts below ground so a slope never shows its cut base.
  const dir = [(rng() - 0.5) * style.lean, 1, (rng() - 0.5) * style.lean];
  const l = Math.hypot(dir[0], dir[1], dir[2]);
  limb([0, -0.2, 0], [dir[0] / l, dir[1] / l, dir[2] / l], style.len + 0.2, style.r, style.depth);
  if (style.snag) {
    // Splintered top of the broken stem.
    const k = (style.len + 0.2) / l;
    const top = [dir[0] * k, -0.2 + dir[1] * k, dir[2] * k];
    for (let i = 0; i < 4; i++) {
      const a = i * 1.7;
      mm.strut(top, [top[0] + Math.cos(a) * 0.12, top[1] + 0.3 + rng() * 0.35, top[2] + Math.sin(a) * 0.12],
        style.r * 0.32, 0x3a3128, 4, 0);
    }
  }
  const mesh = mm.build();
  mesh.material.dispose();
  return mesh.geometry;
}

export const CACTUS_VARIANTS = 3;

// Cactus standing on y = 0. Trunk height H, visual radius R.
//   0: two-armed saguaro, 1: tall one-armed with buds, 2: barrel cluster.
// Colours are baked; instances only vary brightness.
export function buildCactusGeometry(H, R, variant = 0) {
  const mm = new MergedMesh();
  const GREEN = 0x5c8a4a;
  const DARK = 0x4a7640;
  const SIDES = 7;
  const arm = (x, y, z, dir, r, len, up) => {
    // Horizontal stub that starts inside the trunk, then the upright limb.
    const x0 = x * 0.4;
    mm.strut([x0, y, z], [x + dir * len, y, z], r, GREEN, SIDES, r);
    mm.strut([x + dir * len, y - r * 0.4, z], [x + dir * len, y + up, z], r, GREEN, SIDES, r * 0.8);
    mm.strut([x + dir * len, y + up, z], [x + dir * len, y + up + r * 0.5, z], r * 0.8, GREEN, SIDES, 0);
    return [x + dir * len, y + up + r * 0.5, z];
  };
  const flower = (p, hex) => {
    for (let i = 0; i < 3; i++) {
      const a = i * 2.1;
      mm.ico({ x: p[0] + Math.cos(a) * 0.06, y: p[1] + 0.02, z: p[2] + Math.sin(a) * 0.06, r: 0.07, color: hex });
    }
  };

  if (variant === 2) {
    // Low cluster of ribbed barrels.
    const barrels = [[0, 0, 0.42, 0.95], [0.48, 0.12, 0.3, 0.7], [-0.3, 0.4, 0.26, 0.55], [-0.2, -0.42, 0.22, 0.45]];
    for (const [x, z, r, h] of barrels) {
      mm.strut([x, -0.1, z], [x, h * 0.75, z], r, GREEN, 9, r * 0.92);
      mm.strut([x, h * 0.75, z], [x, h, z], r * 0.92, DARK, 9, r * 0.35);
      flower([x, h, z], 0xd8c040);
    }
  } else if (variant === 1) {
    const h = H * 1.18;
    mm.strut([0, -0.1, 0], [0, h, 0], R * 0.9, GREEN, SIDES, R * 0.78);
    mm.strut([0, h, 0], [0, h + R * 0.45, 0], R * 0.78, GREEN, SIDES, 0);
    const tip = arm(R * 0.55, h * 0.5, 0, 1, R * 0.5, R * 1.0, h * 0.3);
    flower([0, h + R * 0.42, 0], 0xd86a8a);
    flower(tip, 0xd86a8a);
  } else {
    mm.strut([0, -0.1, 0], [0, H, 0], R, GREEN, SIDES, R * 0.85);
    mm.strut([0, H, 0], [0, H + R * 0.5, 0], R * 0.85, GREEN, SIDES, 0);
    arm(-R * 0.65, H * 0.42, 0, -1, R * 0.55, R * 0.95, H * 0.30);
    arm(R * 0.65, H * 0.58, 0, 1, R * 0.45, R * 0.8, H * 0.22);
  }
  const mesh = mm.build();
  mesh.material.dispose();
  return mesh.geometry;
}

export const COLUMN_VARIANTS = 3;

// Ruined column of height 1 and radius ~0.5 (instances stretch it).
//   0: plain drum, 1: fluted with base and capital, 2: broken, jagged top.
export function buildColumnGeometry(variant) {
  const mm = new MergedMesh();
  const STONE = 0xffffff;
  const rng = seededRng(4401 + variant * 31);
  const fluted = (y0, y1, r0, r1) => {
    const g = new THREE.CylinderGeometry(r1, r0, y1 - y0, 16, 1);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i);
      const k = Math.round(Math.atan2(z, x) / (Math.PI / 8));
      if (Math.abs(k) % 2 === 1) p.setXYZ(i, x * 0.9, p.getY(i), z * 0.9);
    }
    mm.add(g, { pos: [0, (y0 + y1) / 2, 0], color: (t) => (t % 4 < 2 ? 0xf2f0ea : 0xdcd8cf) });
    g.dispose();
  };
  if (variant === 0) {
    mm.cyl({ y: 0, h: 1, r: 0.58, r2: 0.5, seg: 7, color: STONE });
  } else {
    mm.box({ y: 0, h: 0.07, w: 1.3, d: 1.3, color: 0xd8d4cb });
    mm.cyl({ y: 0.07, h: 0.04, r: 0.6, r2: 0.56, seg: 14, color: 0xe6e2da });
    if (variant === 1) {
      fluted(0.1, 0.9, 0.52, 0.47);
      mm.cyl({ y: 0.9, h: 0.05, r: 0.5, r2: 0.62, seg: 14, color: 0xe6e2da });
      mm.box({ y: 0.95, h: 0.05, w: 1.28, d: 1.28, color: 0xd8d4cb });
    } else {
      fluted(0.1, 0.74, 0.52, 0.49);
      // Jagged break: wedges of the shaft standing at different heights.
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2 + rng() * 0.4;
        const top = 0.8 + rng() * 0.2;
        mm.box({
          x: Math.cos(a) * 0.24, z: Math.sin(a) * 0.24, y: 0.7, h: top - 0.7,
          w: 0.42, d: 0.34, ry: -a, rx: (rng() - 0.5) * 0.25, rz: (rng() - 0.5) * 0.25,
          color: i % 2 ? 0xe2ded6 : 0xcfcbc2
        });
      }
    }
  }
  const mesh = mm.build();
  mesh.material.dispose();
  return mesh.geometry;
}

// Fallen log of length 1 along X (instances stretch X only). The +X end is
// the thicker root end. Bark is baked brown, cut ends pale.
export function buildLogGeometry() {
  const g = new THREE.CylinderGeometry(0.22, 0.30, 1, 7, 2).rotateZ(Math.PI / 2);
  const flat = g.toNonIndexed();
  g.dispose();
  flat.computeVertexNormals();
  const n = flat.attributes.normal;
  const p = flat.attributes.position;
  const colors = new Float32Array(p.count * 3);
  const bark = new THREE.Color(0x4a3420), cut = new THREE.Color(0x9a7a50), c = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    const end = Math.abs(n.getX(i)) > 0.9;
    c.copy(end ? cut : bark);
    if (!end) c.multiplyScalar(0.85 + hash2(Math.floor(i / 3), 5, 71) * 0.3);
    colors[i * 3] = c.r; colors[i * 3 + 1] = c.g; colors[i * 3 + 2] = c.b;
  }
  flat.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return flat;
}

// Log details, not stretched with the log: broken branch stub (origin on
// the log axis, pointing up) and root plate (origin at the root end, +X out).
export function buildLogStubGeometry() {
  const mm = new MergedMesh();
  mm.strut([0, 0, 0], [0.12, 0.55, 0.05], 0.09, 0x4a3420, 5, 0.06);
  mm.strut([0.12, 0.55, 0.05], [0.16, 0.68, 0.06], 0.06, 0x8a6a44, 4, 0);
  const mesh = mm.build();
  mesh.material.dispose();
  return mesh.geometry;
}

export function buildLogRootGeometry() {
  const mm = new MergedMesh();
  mm.cyl({ x: 0.02, cy: 0, h: 0.08, r: 0.42, seg: 8, rz: Math.PI / 2, color: 0x3e2c1c });
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2 + 0.3;
    const len = 0.45 + hash2(i, 3, 91) * 0.3;
    mm.strut([0, Math.sin(a) * 0.18, Math.cos(a) * 0.18],
      [0.18 + hash2(i, 4, 91) * 0.2, Math.sin(a) * len, Math.cos(a) * len], 0.08, 0x3e2c1c, 4, 0.02);
  }
  const mesh = mm.build();
  mesh.material.dispose();
  return mesh.geometry;
}

// Joins vertex-coloured geometries into one; `shades` (optional) scales each
// part's colours so merged lobes still read apart.
export function concatGeometries(geos, shades = null) {
  const pos = [];
  const col = [];
  geos.forEach((g, k) => {
    const flat = g.index ? g.toNonIndexed() : g;
    const p = flat.attributes.position.array;
    const c = flat.attributes.color ? flat.attributes.color.array : null;
    const s = shades ? shades[k] : 1;
    for (let i = 0; i < p.length; i++) {
      pos.push(p[i]);
      col.push(c ? c[i] * s : s);
    }
    if (flat !== g) flat.dispose();
    g.dispose();
  });
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  out.computeVertexNormals();
  return out;
}

// Half extents (x, z) of a model's foot: the vertices within `band` of its
// lowest point. Roofs and branches overhang; only the foot meets the ground.
export function baseFootprint(geo, band = 0.35) {
  const p = geo.attributes.position;
  let minY = Infinity;
  for (let i = 0; i < p.count; i++) minY = Math.min(minY, p.getY(i));
  let ax = 0, az = 0;
  for (let i = 0; i < p.count; i++) {
    if (p.getY(i) > minY + band) continue;
    ax = Math.max(ax, Math.abs(p.getX(i)));
    az = Math.max(az, Math.abs(p.getZ(i)));
  }
  return { ax, az };
}
