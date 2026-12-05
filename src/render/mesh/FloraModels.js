import * as THREE from 'three';
import { hash2 } from '../../sim/TerrainNoise.js';
import { MergedMesh } from '../camp/CampGeometry.js';

// Shared low-poly shapes of the battlefield vegetation and boulders. All carry
// vertex colours (shading baked in); instance colours supply the biome hue.

export const BOULDER_VARIANTS = 3;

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

function blob(r, x, y, z, seed) {
  return roughen(new THREE.IcosahedronGeometry(r, 0), 0.42, seed).translate(x, y, z);
}

// Leaf crown of radius ~1: a core with smaller clumps breaking the outline.
export function buildCrownGeometry(seed = 5) {
  const parts = [blob(0.86, 0, 0, 0, seed)];
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + hash2(i, seed, 3) * 1.2;
    parts.push(blob(0.42 + hash2(i, seed, 4) * 0.16, Math.cos(a) * 0.66,
      -0.28 + hash2(i, seed, 5) * 0.72, Math.sin(a) * 0.66, seed + i + 1));
  }
  parts.push(blob(0.46, 0.12, 0.7, -0.08, seed + 9));
  return shadeByHeight(merge(parts), 0.58, 1.22, 0.16, seed);
}

// Bush standing on y=0, about 1 wide and 1 high.
export function buildBushGeometry() {
  const parts = [
    blob(0.72, 0, 0.45, 0, 131),
    blob(0.5, 0.55, 0.28, 0.2, 132),
    blob(0.46, -0.45, 0.26, 0.4, 133),
    blob(0.42, -0.1, 0.24, -0.58, 134)
  ];
  return shadeByHeight(merge(parts), 0.55, 1.25, 0.2, 131);
}

export function buildBoulderGeometry(variant) {
  const seed = 201 + variant * 19;
  const geo = roughen(new THREE.IcosahedronGeometry(1, 1), 0.5, seed);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    let y = pos.getY(i);
    // A flat sheared top on one side and a squat base.
    y = Math.min(y, 0.62 + x * (variant - 1) * 0.35);
    if (y < -0.45) y = -0.45 + (y + 0.45) * 0.25;
    pos.setY(i, y);
  }
  geo.computeVertexNormals();
  return shadeByHeight(geo, 0.62, 1.12, 0.2, seed);
}

// One skirt of a pine from y=0 to `height`: a notched, drooping rim.
export function buildPineTierGeometry(radius, height, seed) {
  const SIDES = 11;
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

// Leaning, ringed trunk with drooping fronds. Base at y=0.
export function buildPalmGeometry(height, crownRadius) {
  const mm = new MergedMesh();
  const SEGMENTS = 5;
  const lean = height * 0.13;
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
  const FRONDS = 8;
  const reach = crownRadius * 1.65;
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
  // Coconuts / heart of the crown.
  const heart = new THREE.IcosahedronGeometry(0.24, 0).translate(top[0], top[1] - 0.06, top[2]);
  const flat = heart.index ? heart.toNonIndexed() : heart;
  const hp = flat.attributes.position.array;
  leaf.set(0x4a3a1e);
  for (let v = 0; v < hp.length; v += 3) {
    pos.push(hp[v], hp[v + 1], hp[v + 2]);
    col.push(leaf.r, leaf.g, leaf.b);
  }
  heart.dispose();

  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  out.computeVertexNormals();
  return out;
}
