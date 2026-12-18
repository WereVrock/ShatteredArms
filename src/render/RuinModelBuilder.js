import * as THREE from 'three';
import { MergedMesh } from './camp/CampGeometry.js';
import { RuinModels } from '../config/RuinConfig.js';
import { EXTRA_LOOKS, BASE_LOOKS, ruinVariantCount } from './RuinExtraLooks.js';

// Detailed geometry for the ruin models of RuinConfig: coursed masonry, broken
// tops, fluted columns, rubble. One merged vertex-coloured geometry per
// (model, variant); TerrainObstacleView instances it. Sizes follow each
// model's collision radius and height, which stay the sim's business.
//
// All builders work in model space: origin at the base centre, +Y up. Colours
// are linear RGB triples, like RuinConfig.

// Variants 0-2 are built here; further looks live in RuinExtraLooks.js.
export { ruinVariantCount };

const WOOD = [0.23, 0.14, 0.075];
const WOOD_DARK = [0.13, 0.08, 0.045];
const IRON = [0.07, 0.07, 0.08];
const VOID = [0.025, 0.022, 0.02];
const BONE_TOMB = [0.62, 0.58, 0.48];
const THATCH = [0.34, 0.25, 0.09];
const PLASTER = [0.62, 0.55, 0.42];
const WATER = [0.03, 0.09, 0.11];
const SACK = [0.42, 0.33, 0.19];
const MOSS = [0.09, 0.15, 0.045];

function makeRng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Drawing context of one model: merged mesh, RNG and the stone colour.
// detail = the close-up (tier 0) build: the same ruin with the same layout (the
// main rng stream is untouched), plus chipped corners, cracks, moss, grass
// tufts, ivy and more pebbles, all drawn from a second rng.
// low = the simplified (tiers 3-4) build: same layout and rng draws, but wall
// courses are merged into long slabs, small stones and flutes are left out.
function context(base, seed, detail = false, low = false) {
  const mm = new MergedMesh();
  const rng = makeRng(seed);
  const jit = (v) => (rng() - 0.5) * 2 * v;
  const tone = (c, k = 1, vary = 0.1) => {
    const s = k * (1 + jit(vary));
    return new THREE.Color().setRGB(c[0] * s, c[1] * s, c[2] * s);
  };
  const stone = (k = 1, vary = 0.13) => tone(base, k, vary);

  // A cut stone: a box that is never quite square to its neighbours.
  const dr = detail ? makeRng(seed ^ 0x5bd1e995) : null;
  const dj = (v) => (dr() - 0.5) * 2 * v;
  const dcol = (c, k = 1, vary = 0.1) => {
    const t = k * (1 + dj(vary));
    return new THREE.Color().setRGB(c[0] * t, c[1] * t, c[2] * t);
  };
  const GRASS = [0.07, 0.15, 0.04];
  const IVY = [0.05, 0.13, 0.04];

  // A little tuft of grass blades (close-up only).
  const tuft = (x, y, z, s = 1) => {
    const n = 4 + ((dr() * 3) | 0);
    for (let i = 0; i < n; i++) {
      const a = dr() * Math.PI * 2;
      mm.cone({ x: x + Math.cos(a) * 0.03 * s, z: z + Math.sin(a) * 0.03 * s, y,
        r: 0.012 * s, h: (0.09 + dr() * 0.1) * s, seg: 3, open: false,
        rx: Math.sin(a) * 0.45, rz: -Math.cos(a) * 0.45, color: dcol(GRASS, 1, 0.3) });
    }
  };

  // Weathering of one placed stone: chipped corner, crack, moss, tuft.
  const decorate = (x, y, z, w, h, d, ry) => {
    const co = Math.cos(ry), si = Math.sin(ry);
    const at = (lx, ly, lz) => [x + lx * co + lz * si, y + ly, z - lx * si + lz * co];
    if (dr() < 0.4 && w > 0.2) {
      const s = 0.05 + dr() * 0.07;
      const p = at((dr() < 0.5 ? -1 : 1) * w * 0.46, h - s * 0.3, (dr() < 0.5 ? -1 : 1) * d * 0.44);
      mm.box({ x: p[0], cy: p[1], z: p[2], w: s * 1.6, h: s, d: s * 1.4,
        rx: dj(0.6), ry: ry + dj(0.6), rz: dj(0.6), color: dcol(base, 0.7, 0.1) });
    }
    if (dr() < 0.22 && h > 0.15) {
      const sz = dr() < 0.5 ? 1 : -1;
      const ch = h * (0.45 + dr() * 0.45);
      const p = at(dj(0.3) * w, h * 0.5, sz * (d / 2 + 0.004));
      mm.box({ x: p[0], cy: p[1], z: p[2], w: 0.02, h: ch, d: 0.012, ry, rz: dj(0.5), color: dcol(base, 0.42, 0.05) });
    }
    if (dr() < 0.2) {
      const p = at(dj(0.3) * w, h, dj(0.3) * d);
      mm.ico({ x: p[0], y: p[1], z: p[2], r: Math.min(w, d) * (0.2 + dr() * 0.15), sy: 0.32,
        ry: dr() * 3, color: dcol(MOSS, 1.15, 0.25) });
    }
    if (dr() < 0.05) {
      const p = at(dj(0.3) * w, h, dj(0.3) * d);
      tuft(p[0], p[1], p[2], 0.9);
    }
  };

  // A strand of ivy climbing a wall face up to topY.
  const ivy = (x, z, topY) => {
    let px = x, py = 0.04;
    const step = 0.2;
    while (py < topY - 0.1) {
      const nx = x + dj(0.07);
      const ny = py + step;
      mm.strut([px, py, z], [nx, ny, z], 0.011, dcol(IVY, 0.6, 0.1), 3);
      for (const s of [-1, 1]) {
        mm.ico({ x: nx + s * (0.04 + dr() * 0.04), y: ny - 0.02, z: z + 0.006, r: 0.036,
          sy: 0.55, sz: 0.3, rz: dj(1), color: dcol(IVY, 1.1, 0.3) });
      }
      px = nx; py = ny;
    }
  };

  const block = (x, y, z, w, h, d, o = {}) => {
    const rx = (o.rx || 0) + jit(o.wobble ?? 0.015);
    const ry = (o.ry || 0) + jit(o.wobble ?? 0.025);
    const rz = (o.rz || 0) + jit(o.wobble ?? 0.015);
    const col = o.color || stone(o.k);
    if (low && (o.skip || (!o.color && w * h * d < 0.03))) return;
    mm.box({ x, y, z, w, h, d, rx, ry, rz, color: col });
    if (detail && !o.color) decorate(x, y, z, w, h, d, ry);
  };

  // Coursed wall along X. top(u), u = -1..1, is the height left standing.
  const wall = (cx, cz, width, depth, rows, rowH, blockW, top, o = {}) => {
    const placed = [];
    const flat = (k) => new THREE.Color().setRGB(base[0] * k, base[1] * k, base[2] * k);
    for (let r = 0; r < rows; r++) {
      let x = -width / 2;
      let w = r % 2 ? blockW * 0.55 : blockW;
      let run = null;
      const flush = () => {
        if (!run) return;
        mm.box({ x: (run[0] + run[1]) / 2, y: r * rowH, z: cz, w: run[1] - run[0], h: rowH - 0.03,
          d: depth, color: flat((o.k || 1) * (0.92 + ((r * 7) % 5) * 0.03)) });
        run = null;
      };
      while (x < width / 2 - 0.02) {
        const bw = Math.min(w * (1 + jit(0.15)), width / 2 - x);
        const mid = x + bw / 2;
        if ((r + 0.6) * rowH <= top(mid / (width / 2))) {
          const bx = cx + mid + jit(0.015);
          const bz = cz + jit(0.025);
          const bd = depth * (1 + jit(0.05));
          if (low) {
            block(bx, r * rowH, bz, bw - 0.035, rowH - 0.03, bd, { ...o, skip: true });
            const x0 = bx - (bw - 0.035) / 2;
            const x1 = bx + (bw - 0.035) / 2;
            run = run ? [Math.min(run[0], x0), Math.max(run[1], x1)] : [x0, x1];
          } else {
            block(bx, r * rowH, bz, bw - 0.035, rowH - 0.03, bd, o);
          }
          if (detail) placed.push([cx + mid, cz, (r + 1) * rowH]);
        } else flush();
        x += bw;
        w = blockW;
      }
      flush();
    }
    if (detail && placed.length > 6 && depth > 0.3) {
      for (let i = 0; i < 3; i++) {
        const q = placed[(dr() * placed.length) | 0];
        ivy(q[0], q[1] + depth / 2 + 0.015, q[2] * (0.6 + dr() * 0.4));
        tuft(q[0] + dj(0.2), 0, q[1] + depth / 2 + 0.06, 1.1);
      }
    }
  };

  // Broken stone lying around.
  const rubble = (cx, cz, radius, count, size, y = 0) => {
    for (let i = 0; i < count; i++) {
      const a = rng() * Math.PI * 2;
      const d = Math.sqrt(rng()) * radius;
      const s = size * (0.45 + rng() * 0.8);
      const x = cx + Math.cos(a) * d;
      const z = cz + Math.sin(a) * d;
      const skip = low && i % 2 === 1;
      if (rng() < 0.55) {
        const rx = rng() * 3, ry = rng() * 3;
        const color = stone(0.85);
        if (!skip) mm.rock({ x, y: y + s * 0.35, z, r: s * 0.65, sy: 0.7, rx, ry, color });
      } else {
        const rx = jit(0.35), ry = rng() * 3, rz = jit(0.35);
        const color = stone(0.95);
        if (!skip) mm.box({ x, cy: y + s * 0.3, z, w: s * 1.5, h: s * 0.7, d: s, rx, ry, rz, color });
      }
    }
    if (detail) {
      // Chips and gravel between the big pieces, grass pushing through.
      for (let i = 0; i < Math.ceil(count * 1.4); i++) {
        const a = dr() * Math.PI * 2;
        const dd = Math.sqrt(dr()) * radius * 1.15;
        const q = size * (0.12 + dr() * 0.22);
        mm.rock({ x: cx + Math.cos(a) * dd, y: y + q * 0.3, z: cz + Math.sin(a) * dd, r: q, sy: 0.65,
          rx: dr() * 3, ry: dr() * 3, color: dcol(base, 0.8, 0.15) });
      }
      for (let i = 0; i < Math.ceil(count / 3); i++) {
        const a = dr() * Math.PI * 2;
        const dd = Math.sqrt(dr()) * radius * 1.1;
        tuft(cx + Math.cos(a) * dd, y, cz + Math.sin(a) * dd, 1);
      }
    }
  };

  // Fluted column shaft of stacked drums, from y0 up.
  const shaft = (x, z, y0, height, radius, drums) => {
    const dh = height / drums;
    for (let i = 0; i < drums; i++) {
      const r = radius * (1 - 0.12 * (i / Math.max(1, drums)));
      const ox = x + jit(0.03);
      const oz = z + jit(0.03);
      const y = y0 + i * dh;
      mm.cyl({ x: ox, z: oz, y, r: r * 0.9, r2: r * 0.88, h: dh - 0.025, seg: low ? 8 : 14, color: stone(0.88, 0.07) });
      const flute = stone(1.08, 0.05);
      for (let k = 0; k < (low ? 0 : 12); k++) {
        const a = k / 12 * Math.PI * 2;
        const cx = Math.cos(a) * r * 0.9;
        const cz = Math.sin(a) * r * 0.9;
        mm.strut([ox + cx, y + 0.01, oz + cz], [ox + cx * 0.98, y + dh - 0.035, oz + cz * 0.98],
          r * 0.12, flute, 5);
      }
    }
  };

  // Jagged stump on top of a broken shaft or pier.
  const jagged = (x, y, z, radius, count) => {
    for (let i = 0; i < count; i++) {
      const a = rng() * Math.PI * 2;
      const d = rng() * radius * 0.65;
      mm.cone({ x: x + Math.cos(a) * d, z: z + Math.sin(a) * d, y: y - 0.04,
        r: radius * (0.25 + rng() * 0.25), h: 0.12 + rng() * 0.35, seg: 4,
        ry: rng() * 3, rx: jit(0.2), open: false, color: stone(0.9) });
    }
  };

  return { mm, rng, jit, tone, stone, block, wall, rubble, shaft, jagged, detail, low, tuft, dr, dj, dcol };
}

// ---------- Temple ----------

function templeColumn(c, v) {
  const { mm, stone, block, shaft, jagged, rubble, jit } = c;
  block(0, 0, 0, 1.34, 0.16, 1.34);
  block(0, 0.16, 0, 1.12, 0.14, 1.12, { k: 1.05 });
  mm.torus({ y: 0.36, R: 0.5, tube: 0.075, rx: Math.PI / 2, seg: 18, color: stone(1.05) });
  const height = [2.86, 1.9, 2.35][v];
  shaft(0, 0, 0.38, height, 0.5, [5, 3, 4][v]);
  const top = 0.38 + height;
  if (v === 0) {
    mm.cyl({ y: top, r: 0.42, r2: 0.62, h: 0.16, seg: 14, color: stone(1.1) });
    block(0, top + 0.16, 0, 1.28, 0.2, 1.28, { k: 1.08 });
  } else {
    jagged(0, top, 0, 0.44, 7);
    // The fallen upper drum.
    mm.cyl({ x: 0.72 + jit(0.1), cy: 0.22, z: 0.45, r: 0.24, h: 0.6, seg: 12,
      rz: Math.PI / 2, ry: 0.7, color: stone(0.95) });
  }
  rubble(0, 0, 0.9, 7, 0.17);
}

function templeDrum(c, v) {
  const { mm, stone, rubble, jit } = c;
  const lengths = [[1.25], [0.62, 0.55], [0.8, 0.35]][v];
  let z = -0.65;
  lengths.forEach((len, i) => {
    const x = i === 0 ? 0 : jit(0.28);
    const yaw = i === 0 ? jit(0.08) : jit(0.35);
    const zc = z + len / 2;
    mm.cyl({ x, z: zc, cy: 0.46, r: 0.46, h: len, seg: 14, rx: Math.PI / 2, ry: yaw, color: stone(0.9) });
    const flute = stone(1.08, 0.05);
    for (let k = 0; k < 12; k++) {
      const a = k / 12 * Math.PI * 2;
      const ox = Math.cos(a) * 0.46;
      const oy = 0.46 + Math.sin(a) * 0.46;
      const dx = Math.sin(yaw) * len / 2;
      const dz = Math.cos(yaw) * len / 2;
      const px = ox * Math.cos(yaw);
      const pz = -ox * Math.sin(yaw);
      mm.strut([x + px - dx, oy, zc + pz - dz], [x + px + dx, oy, zc + pz + dz], 0.058, flute, 5);
    }
    // Dowel hole on the end face.
    mm.box({ x: x + Math.sin(yaw) * (len / 2), cy: 0.46, z: zc + Math.cos(yaw) * (len / 2),
      w: 0.15, h: 0.15, d: 0.03, ry: yaw, color: new THREE.Color().setRGB(...VOID) });
    z += len + 0.14;
  });
  rubble(0, 0, 0.85, 6, 0.15);
}

function templeAltar(c, v) {
  const { mm, tone, stone, block, rubble } = c;
  block(0, 0, 0, 1.75, 0.16, 1.22);
  block(0, 0.16, 0, 1.52, 0.14, 1.04, { k: 1.04 });
  block(0, 0.3, 0, 1.2, 0.66, 0.72, { k: 0.94, wobble: 0.004 });
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) block(sx * 0.62, 0.3, sz * 0.38, 0.18, 0.66, 0.18, { k: 1.1 });
  }
  for (const sz of [-1, 1]) {
    block(0, 0.46, sz * 0.365, 0.74, 0.36, 0.04, { k: 0.72, wobble: 0 });
    mm.torus({ x: 0, y: 0.64, z: sz * 0.395, R: 0.12, tube: 0.025, color: stone(1.12) });
  }
  block(0, 0.96, 0, 1.54, 0.08, 1.0, { k: 1.02 });
  if (v === 1) {
    // Cracked slab, one half slid off.
    block(-0.42, 1.04, 0, 0.8, 0.16, 1.02, { k: 1.1 });
    block(0.72, 0.62, 0.35, 0.78, 0.16, 1.0, { k: 1.06, rz: -0.95 });
  } else {
    block(0, 1.04, 0, 1.64, 0.16, 1.08, { k: 1.1 });
    mm.cyl({ x: v === 2 ? 0.45 : 0, y: 1.2, r: 0.13, r2: 0.27, h: 0.14, seg: 10, color: stone(0.85) });
    mm.disc({ x: v === 2 ? 0.45 : 0, y: 1.343, r: 0.22, color: tone(VOID) });
  }
  rubble(0, 0, 1.05, 6, 0.13);
}

function templePediment(c, v) {
  const { block, rubble, mm, stone, jit } = c;
  // Fallen entablature with the gable resting on it, partly sunk.
  block(0, -0.04, 0, 1.9, 0.3, 0.62);
  for (let i = -3; i <= 3; i++) block(i * 0.26, 0.26, 0.02, 0.12, 0.13, 0.58, { k: 0.9 });
  const rows = v === 2 ? 2 : 3;
  for (let r = 0; r < rows; r++) {
    const w = 1.62 - r * 0.46;
    c.wall(v === 1 ? -0.1 * r : 0, 0, w, 0.4, 1, 0.24, 0.5, () => 1);
    c.mm.box({ x: 0, y: 0.39 + r * 0.23, z: 0, w: w * 0.96, h: 0.21, d: 0.34, color: stone(0.97) });
  }
  const slope = 0.44;
  for (const s of [-1, 1]) {
    if (v === 1 && s === 1) {
      block(1.0, 0.02, 0.55, 0.95, 0.13, 0.44, { k: 1.1, ry: 0.6, rz: jit(0.15) });
      continue;
    }
    mm.box({ x: s * 0.46, cy: 0.39 + rows * 0.2, z: 0, w: 1.04, h: 0.12, d: 0.54,
      rz: -s * slope, color: stone(1.12) });
  }
  rubble(0, 0.1, 1.0, 8, 0.15);
}

// ---------- Fortress ----------

function fortressTower(c, v) {
  const { mm, tone, stone, rng, jit, rubble } = c;
  const R = 0.84;
  const rowH = 0.36;
  const per = 13;
  const full = [11, 9, 10][v];
  const breach = rng() * Math.PI * 2;
  mm.cyl({ y: 0, r: R - 0.2, h: (full - 3) * rowH, seg: 12, color: tone(VOID) });
  mm.cyl({ y: 0, r: R + 0.17, r2: R + 0.06, h: 0.34, seg: 13, color: stone(0.82) });
  for (let r = 0; r < full; r++) {
    for (let i = 0; i < per; i++) {
      const a = (i + (r % 2) * 0.5) / per * Math.PI * 2;
      const off = Math.abs(Math.atan2(Math.sin(a - breach), Math.cos(a - breach)));
      // The upper rows are broken open towards one side.
      if (r > full - 6 && off < (r - (full - 6)) * 0.34 + jit(0.2)) continue;
      const w = 2 * Math.PI * R / per - 0.035;
      const bd = 0.26 + jit(0.025);
      const bc = stone();
      // Simplified build: the intact lower rings are one solid drum (below).
      if (!(c.low && r <= full - 6)) {
        mm.box({ x: Math.sin(a) * (R - 0.11), y: r * rowH, z: Math.cos(a) * (R - 0.11),
          w, h: rowH - 0.03, d: bd, ry: a, color: bc });
      }
      if (r === full - 1 && i % 2 === 0) {
        mm.box({ x: Math.sin(a) * (R - 0.06), y: full * rowH, z: Math.cos(a) * (R - 0.06),
          w: w * 0.9, h: 0.36, d: 0.3, ry: a, color: stone(1.08) });
      }
    }
  }
  if (c.low) {
    mm.cyl({ y: 0, r: R + 0.02, r2: R, h: (full - 5) * rowH - 0.03, seg: 13, color: stone(0.95, 0.03) });
  }
  for (let i = 0; i < 3; i++) {
    const a = breach + Math.PI + (i - 1) * 1.25;
    mm.box({ x: Math.sin(a) * R, y: 1.2 + i % 2 * 0.75, z: Math.cos(a) * R,
      w: 0.11, h: 0.48, d: 0.06, ry: a, color: tone(VOID) });
  }
  rubble(Math.sin(breach) * 1.0, Math.cos(breach) * 1.0, 0.55, 10, 0.2);
}

function fortressWall(c, v) {
  const { wall, rubble, jit, rng, block } = c;
  const bite = jit(0.6);
  const top = (u) => {
    if (v === 0) return 2.4 - (rng() < 0.3 ? 0.3 : 0);
    if (v === 1) return 2.45 - Math.max(0, 1.7 - Math.abs(u - bite) * 2.4) - rng() * 0.2;
    return 2.4 - (u + 1) * 0.62 - rng() * 0.25;
  };
  wall(0, 0, 2.62, 0.6, 7, 0.34, 0.56, top);
  wall(0, 0, 2.66, 0.76, 1, 0.24, 0.66, () => 1, { k: 0.85 });
  if (v === 0) {
    for (const x of [-1.04, -0.35, 0.35, 1.04]) {
      if (rng() < 0.8) block(x, 2.37, 0, 0.38, 0.34, 0.62, { k: 1.07 });
    }
  }
  rubble(bite * 1.1, 0.62, 0.55, 6, 0.17);
  rubble(-bite, -0.55, 0.45, 4, 0.13);
}

function fortressGate(c, v) {
  const { mm, tone, block, stone, rubble, jagged } = c;
  const rows = [9, 7, 9][v];
  block(0, 0, 0, 1.14, 0.3, 1.14, { k: 0.85 });
  for (let r = 0; r < rows; r++) {
    const y = 0.3 + r * 0.36;
    for (const s of [-1, 1]) {
      if (r % 2) block(s * 0.215, y, 0, 0.4, 0.33, 0.84);
      else block(0, y, s * 0.215, 0.84, 0.33, 0.4);
    }
  }
  const top = 0.3 + rows * 0.36;
  if (v === 1) {
    jagged(0, top, 0, 0.5, 8);
  } else {
    block(0, top, 0, 1.16, 0.2, 1.16, { k: 1.08 });
    mm.cone({ y: top + 0.2, r: 0.55, h: 0.36, seg: 4, ry: Math.PI / 4, open: false, color: stone(0.9) });
  }
  // Springer of the lost arch, and the hinge irons of the gate leaf.
  if (v !== 1) {
    block(0.55, 2.5, 0, 0.34, 0.3, 0.62, { rz: 0.25 });
    block(0.78, 2.77, 0, 0.36, 0.28, 0.6, { rz: 0.55 });
  }
  for (const y of [0.7, 1.85]) {
    mm.box({ x: 0.44, y, z: 0.12, w: 0.07, h: 0.16, d: 0.34, color: tone(IRON) });
    mm.box({ x: 0.55, y: y + 0.04, z: 0.24, w: 0.2, h: 0.08, d: 0.05, color: tone(IRON) });
  }
  rubble(0, 0, 0.9, 6, 0.16);
}

function fortressRubble(c) {
  const { mm, tone, rubble, block, jit, rng } = c;
  rubble(0, 0, 0.5, 16, 0.38);
  rubble(0, 0, 0.35, 8, 0.32, 0.28);
  rubble(0, 0, 1.15, 12, 0.17);
  for (let i = 0; i < 3; i++) {
    block(jit(0.5), 0.35 + rng() * 0.3, jit(0.5), 0.6, 0.28, 0.34, { rx: jit(0.5), ry: rng() * 3, rz: jit(0.5) });
  }
  mm.strut([-0.9, 0.08, jit(0.4)], [0.55, 1.12, jit(0.4)], 0.085, tone(WOOD_DARK), 5, 0.06);
}

// ---------- Village ----------

function villageHut(c, v) {
  const { mm, tone, jit, rng, block, rubble } = c;
  const W = 1.84;
  const D = 1.44;
  // Stone footing.
  for (const s of [-1, 1]) {
    c.wall(0, s * D / 2, W + 0.14, 0.22, 2, 0.17, 0.34, () => 1);
    for (let z = -D / 2 + 0.2; z < D / 2 - 0.1; z += 0.3) {
      block(s * W / 2, 0, z, 0.22, 0.16, 0.28);
      block(s * W / 2, 0.17, z, 0.22, 0.15, 0.28);
    }
  }
  // Plaster panels, slats of different height where the wall gave way.
  const slats = (len, place, broken) => {
    const n = Math.round(len / 0.23);
    for (let i = 0; i < n; i++) {
      const u = (i + 0.5) / n - 0.5;
      const h = broken ? 0.12 + rng() * 0.5 + Math.abs(u) * 0.5 : 0.98 + jit(0.03);
      place(u * len, h, len / n + 0.005);
    }
  };
  const panel = (x, z, w, d, h) => {
    mm.box({ x, y: 0.32, z, w, h, d, color: tone(PLASTER, 1, 0.07) });
    if (!c.detail) return;
    const { dr, dj, dcol } = c;
    // Damp rising from the footing, and a crack or two in the plaster.
    mm.box({ x, y: 0.32, z, w: w + 0.004, h: Math.min(h, 0.16), d: d + 0.008, color: dcol(PLASTER, 0.62, 0.08) });
    if (dr() < 0.3 && h > 0.4) {
      const flat = d < w;
      const s = z > 0 || x > 0 ? 1 : -1;
      mm.box({ x: flat ? x + dj(w * 0.3) : x + s * (d / 2 + 0.003), cy: 0.32 + h * 0.55, z: flat ? z + s * (d / 2 + 0.003) : z + dj(w * 0.3),
        w: flat ? 0.018 : 0.01, h: h * 0.5, d: flat ? 0.01 : 0.018, rz: dj(0.4), color: dcol(PLASTER, 0.4, 0.05) });
    }
  };
  slats(W, (x, h, w) => { if (Math.abs(x) > 0.27) panel(x, D / 2 - 0.02, w, 0.12, h); }, v === 2);
  slats(W, (x, h, w) => panel(x, -D / 2 + 0.02, w, 0.12, h), v === 1);
  slats(D, (z, h, w) => panel(-W / 2 + 0.02, z, 0.12, w, h), false);
  slats(D, (z, h, w) => panel(W / 2 - 0.02, z, 0.12, w, h), v !== 0);
  // Timber frame.
  const post = (x, z, h) => {
    mm.box({ x, y: 0.3, z, w: 0.13, h, d: 0.13, color: tone(WOOD) });
    if (!c.detail) return;
    // Grain strips and a nail on each face, and a stone-capped foot.
    const { dcol } = c;
    for (const [ox, oz] of [[0.067, 0], [-0.067, 0], [0, 0.067], [0, -0.067]]) {
      mm.box({ x: x + ox, y: 0.36, z: z + oz, w: ox ? 0.012 : 0.03, h: h - 0.1, d: oz ? 0.012 : 0.03, color: dcol(WOOD_DARK, 1, 0.1) });
      mm.box({ x: x + ox * 1.05, y: 0.3 + h * 0.6, z: z + oz * 1.05, w: ox ? 0.02 : 0.03, h: 0.03, d: oz ? 0.02 : 0.03, color: dcol(IRON, 1, 0.1) });
    }
  };
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) post(sx * W / 2, sz * D / 2, 1.08 + jit(0.05));
  for (const sx of [-1, 1]) post(sx * 0.3, D / 2, 0.9);
  mm.box({ x: 0, y: 1.18, z: D / 2, w: 0.74, h: 0.11, d: 0.15, color: tone(WOOD) });
  mm.box({ x: 0, y: 0.32, z: D / 2 - 0.1, w: 0.47, h: 0.86, d: 0.04, color: tone(VOID) });
  mm.box({ x: -W / 2 - 0.05, y: 0.68, z: 0, w: 0.04, h: 0.34, d: 0.36, color: tone(VOID) });
  // Roof: bare rafters, thatch left on some of them.
  const ridge = 1.98;
  if (v !== 2) {
    mm.strut([-W / 2 - 0.08, ridge, 0], [W / 2 + 0.08, ridge - (v === 1 ? 0.25 : 0), 0], 0.055, tone(WOOD_DARK), 5);
    for (const sx of [-1, 1]) {
      mm.strut([sx * W / 2, 1.3, 0], [sx * W / 2, ridge, 0], 0.045, tone(WOOD_DARK), 5);
    }
  }
  for (let i = 0; i <= 5; i++) {
    const x = -W / 2 + i / 5 * W;
    for (const s of [-1, 1]) {
      if (v === 2 && rng() < 0.65) continue;
      if (c.low) continue;
      const y1 = ridge - (v === 1 ? 0.25 * i / 5 : 0);
      mm.strut([x, 1.29, s * (D / 2 + 0.13)], [x, y1, 0], 0.035, tone(WOOD), 4);
    }
  }
  const slope = Math.atan2(ridge - 1.33, D / 2 + 0.1);
  for (let i = 0; i < 8; i++) {
    const x = -W / 2 + (i + 0.5) / 8 * W;
    for (const s of [-1, 1]) {
      const gone = v === 0 ? (s > 0 && i > 5) : v === 1 ? i > 3 : i !== 0 && i !== 6;
      if (gone) continue;
      const slabD = Math.hypot(ridge - 1.33, D / 2 + 0.12) + jit(0.08);
      const slabY = (ridge + 1.33) / 2 + 0.05 + jit(0.02);
      mm.box({ x, cy: slabY, z: s * (D / 4 + 0.06),
        w: W / 8 + 0.03, h: 0.1, d: slabD,
        rx: s * slope, color: tone(THATCH, 1, 0.2) });
      if (c.detail) {
        // Straw ends sticking out of the eaves and lying across the slab.
        const { dr, dj, dcol } = c;
        for (let k = 0; k < 7; k++) {
          const u = (dr() - 0.5) * (W / 8);
          const t = dr();
          const zc = s * (D / 4 + 0.06) + s * Math.cos(slope) * (t - 0.5) * slabD;
          const yc = slabY + Math.sin(slope) * (0.5 - t) * slabD * -1 + 0.055;
          const len = 0.1 + dr() * 0.16;
          mm.strut([x + u - len / 2, yc, zc], [x + u + len / 2, yc + dj(0.03), zc + dj(0.04)], 0.007, dcol(THATCH, 0.8 + dr() * 0.5, 0.15), 3);
        }
        for (let k = 0; k < 4; k++) {
          const u = (dr() - 0.5) * (W / 8);
          mm.strut([x + u, 1.3 + dr() * 0.04, s * (D / 2 + 0.14)], [x + u + dj(0.03), 1.2 + dr() * 0.05, s * (D / 2 + 0.2)], 0.008, dcol(THATCH, 0.8, 0.2), 3);
        }
      }
    }
  }
  // Chimney.
  for (let r = 0; r < (v === 2 ? 5 : 8); r++) block(-0.62, 0.32 + r * 0.24, -0.62, 0.34, 0.22, 0.32, { k: 0.85 });
  if (c.detail) {
    // Door: split plank jamb, hinge irons, a worn stone step.
    const { dcol } = c;
    block(0, 0, D / 2 + 0.16, 0.7, 0.07, 0.3, { k: 0.9 });
    for (const y of [0.55, 1.0]) mm.box({ x: -0.28, y, z: D / 2 + 0.06, w: 0.12, h: 0.06, d: 0.025, color: dcol(IRON, 1, 0.1) });
    for (let i = 0; i < 5; i++) mm.box({ x: -0.2 + i * 0.1, y: 0.32, z: D / 2 - 0.085, w: 0.012, h: 0.86, d: 0.03, color: dcol(VOID, 1.6, 0.1) });
  }
  rubble(0.7, 0.75, 0.4, 5, 0.14);
  if (v !== 0) mm.strut([0.4, 0.06, 0.95], [1.12, 0.3, 0.2], 0.05, tone(WOOD_DARK), 5);
}

function villageWell(c, v) {
  const { mm, tone, stone, jit, rubble } = c;
  const per = 11;
  for (let r = 0; r < 3; r++) {
    for (let i = 0; i < per; i++) {
      if (v === 2 && r === 2 && i < 4) continue;
      const a = (i + r * 0.5) / per * Math.PI * 2;
      mm.box({ x: Math.sin(a) * 0.52, y: r * 0.23, z: Math.cos(a) * 0.52,
        w: 0.29, h: 0.215, d: 0.2 + jit(0.02), ry: a + jit(0.05), color: stone() });
    }
  }
  mm.disc({ y: 0.34, r: 0.45, seg: 14, color: tone(WATER) });
  const postH = v === 1 ? 1.1 : 1.75;
  mm.box({ x: -0.55, y: 0, z: 0, w: 0.11, h: 1.75, d: 0.11, rz: 0.02, color: tone(WOOD) });
  mm.box({ x: 0.55, y: 0, z: 0, w: 0.11, h: postH, d: 0.11, rz: -0.03, color: tone(WOOD) });
  if (v !== 1) {
    mm.strut([-0.64, 1.62, 0], [0.64, 1.62, 0], 0.05, tone(WOOD_DARK), 6);
    mm.strut([0.02, 1.6, 0], [0.02, 1.05, 0], 0.012, tone(SACK, 0.7), 4);
    mm.cyl({ x: 0.02, y: 0.85, r: 0.1, r2: 0.13, h: 0.2, seg: 9, color: tone(WOOD) });
  } else {
    mm.strut([-0.6, 1.62, 0], [0.62, 0.78, 0.18], 0.05, tone(WOOD_DARK), 6);
    mm.cyl({ x: 0.75, cy: 0.13, z: 0.45, r: 0.12, h: 0.22, seg: 9, rz: 1.45, color: tone(WOOD) });
  }
  rubble(0, 0, 0.85, v === 2 ? 8 : 4, 0.12);
}

function villageFence(c, v) {
  const { mm, tone, jit, rubble } = c;
  const lean = jit(0.09);
  mm.strut([0, -0.1, 0], [lean, 1.52, jit(0.06)], 0.13, tone(WOOD), 6, 0.11);
  mm.cone({ x: lean, y: 1.5, r: 0.12, h: 0.14, seg: 6, open: false, color: tone(WOOD, 1.2) });
  for (const [y, i] of [[0.55, 0], [1.12, 1]]) {
    for (const s of [-1, 1]) {
      const len = 0.35 + Math.abs(jit(0.45));
      const droop = (v + i + (s > 0 ? 1 : 0)) % 3 === 0 ? -0.38 : jit(0.07);
      mm.strut([lean * 0.5, y, 0], [s * len, y + droop, jit(0.05)], 0.05, tone(WOOD, 1.1), 4, 0.035);
    }
  }
  mm.torus({ x: lean * 0.7, y: 1.14, R: 0.13, tube: 0.018, rx: Math.PI / 2, color: tone(SACK) });
  rubble(0, 0, 0.3, 3, 0.1);
}

function villageCart(c, v) {
  const { mm, tone, jit, rng } = c;
  const tilt = 0.24;
  const at = (x, y) => [x * Math.cos(tilt) - y * Math.sin(tilt), 0.52 + x * Math.sin(tilt) + y * Math.cos(tilt)];
  const plank = (x, y, z, w, h, d) => {
    const p = at(x, y);
    mm.box({ x: p[0], cy: p[1], z, w, h, d, rz: tilt + jit(0.015), color: tone(WOOD, 1.05, 0.18) });
  };
  for (let i = 0; i < 5; i++) plank(0, 0, -0.34 + i * 0.17, 1.5, 0.07, 0.155);
  for (const s of [-1, 1]) {
    plank(0, 0.13, s * 0.44, 1.52, 0.13, 0.055);
    if (!(v === 1 && s > 0)) plank(0, 0.31, s * 0.45, 1.52, 0.12, 0.055);
    for (const x of [-0.7, 0, 0.7]) plank(x, 0.2, s * 0.47, 0.08, 0.42, 0.05);
  }
  plank(0.74, 0.18, 0, 0.055, 0.26, 0.84);
  const wheel = (x, y, z, flat) => {
    mm.torus({ x, y, z, R: 0.37, tube: 0.055, rx: flat ? Math.PI / 2 : 0, seg: c.low ? 8 : 18, color: tone(WOOD_DARK) });
    for (let k = 0; k < (c.low ? 0 : 4); k++) {
      const a = k / 4 * Math.PI + 0.2;
      const dx = Math.cos(a) * 0.35;
      const dy = Math.sin(a) * 0.35;
      mm.strut([x - dx, flat ? y : y - dy, flat ? z - dy : z],
        [x + dx, flat ? y : y + dy, flat ? z + dy : z], 0.027, tone(WOOD), 4);
    }
    mm.ball({ x, y, z, r: 0.08, seg: 6, color: tone(IRON) });
  };
  wheel(-0.05, 0.4, -0.55, false);
  if (v === 2) wheel(0.05, 0.4, 0.55, false);
  else wheel(0.35, 0.07, 0.88, true);
  mm.strut([-0.05, 0.4, -0.55], [-0.05, 0.4, 0.55], 0.045, tone(WOOD_DARK), 5);
  for (const s of [-1, 1]) {
    mm.strut([-0.7, 0.34, s * 0.3], [-1.45, 0.05, s * 0.34], 0.045, tone(WOOD), 5);
  }
  const sacks = v === 1 ? 4 : 2;
  for (let i = 0; i < sacks; i++) {
    mm.ico({ x: -0.55 - rng() * 0.45, y: 0.15, z: jit(0.65), r: 0.19, sy: 0.75,
      ry: rng() * 3, rz: jit(0.4), color: tone(SACK, 1, 0.15) });
  }
}

// ---------- Tomb ----------

function tombSarcophagus(c, v) {
  const { mm, tone, stone, block, rubble } = c;
  block(0, 0, 0, 2.3, 0.14, 1.1, { k: 0.86 });
  block(0, 0.14, 0, 2.06, 0.56, 0.84, { k: 0.97, wobble: 0.004 });
  for (const s of [-1, 1]) {
    for (let i = -2; i <= 2; i++) {
      block(i * 0.41, 0.24, s * 0.425, 0.28, 0.34, 0.035, { k: 0.68, wobble: 0 });
      block(i * 0.41 + 0.205, 0.14, s * 0.445, 0.075, 0.56, 0.06, { k: 1.1, wobble: 0 });
    }
    block(-1.025, 0.14, s * 0.445, 0.075, 0.56, 0.06, { k: 1.1, wobble: 0 });
  }
  const ajar = v === 1;
  const lx = ajar ? 0.34 : 0;
  const lz = ajar ? 0.14 : 0;
  const yaw = ajar ? 0.2 : 0;
  if (ajar) {
    // Visible inside: dim stone floor with a few old bones (no black hole).
    mm.box({ x: 0, y: 0.7, z: 0, w: 1.9, h: 0.012, d: 0.7, color: stone(0.62) });
    mm.strut([-0.5, 0.72, -0.05], [0.6, 0.72, 0.05], 0.05, tone(BONE_TOMB), 5);
    mm.ball({ x: -0.75, y: 0.75, z: 0.02, r: 0.1, seg: 7, color: tone(BONE_TOMB) });
    for (const dz of [-0.12, 0.12]) mm.strut([0.05, 0.73, dz], [0.4, 0.73, dz * 1.6], 0.03, tone(BONE_TOMB), 5);
  }
  block(lx, 0.715, lz, 2.22, 0.12, 0.98, { k: 1.08, ry: yaw, wobble: 0.003 });
  if (v === 2) {
    mm.cyl({ x: lx, cy: 0.85, z: lz, r: 0.3, h: 2.05, seg: 6, rz: Math.PI / 2, color: stone(1.02) });
  } else {
    // The stone effigy on the lid.
    const ex = (d) => lx + Math.cos(yaw) * d;
    const ez = (d) => lz - Math.sin(yaw) * d;
    mm.ball({ x: ex(-0.72), y: 0.93, z: ez(-0.72), r: 0.13, seg: 8, color: stone(1.1) });
    mm.ball({ x: ex(-0.18), y: 0.86, z: ez(-0.18), r: 0.25, sx: 1.7, sy: 0.55, ry: yaw, seg: 9, color: stone(1.02) });
    mm.strut([ex(0.12), 0.88, ez(0.12)], [ex(0.82), 0.87, ez(0.82)], 0.12, stone(1.02), 7, 0.07);
  }
  rubble(0, 0, 1.15, 5, 0.11);
}

function tombObelisk(c, v) {
  const { mm, tone, stone, block, rubble, jagged, jit } = c;
  block(0, 0, 0, 1.1, 0.22, 1.1, { k: 0.86 });
  block(0, 0.22, 0, 0.9, 0.34, 0.9);
  block(0, 0.56, 0, 0.98, 0.12, 0.98, { k: 1.08 });
  const h = v === 2 ? 2.2 : 3.35;
  const r = 0.47;
  const r2 = v === 2 ? 0.37 : 0.31;
  mm.cyl({ y: 0.68, r, r2, h, seg: 4, ry: Math.PI / 4, color: stone(1.03, 0.05) });
  // Rows of worn glyphs on all four faces.
  for (let y = 1.0; !c.low && y < 0.68 + h - 0.3; y += 0.27) {
    const half = (r + (r2 - r) * ((y - 0.68) / h)) * Math.SQRT1_2;
    for (let f = 0; f < 4; f++) {
      const a = f * Math.PI / 2;
      const off = jit(0.07);
      mm.box({ x: Math.sin(a) * half + Math.cos(a) * off, y, z: Math.cos(a) * half - Math.sin(a) * off,
        w: 0.07 + Math.abs(jit(0.16)), h: 0.07 + Math.abs(jit(0.07)), d: 0.025, ry: a, color: stone(0.62) });
    }
  }
  if (v === 2) {
    jagged(0, 0.68 + h, 0, 0.28, 5);
    mm.cyl({ x: 0.72, cy: 0.18, z: 0.42, r: 0.25, r2: 0.2, h: 0.95, seg: 4, rx: Math.PI / 2, ry: 0.9, color: stone() });
  } else {
    mm.cone({ y: 0.68 + h, r: r2, h: 0.42, seg: 4, ry: Math.PI / 4, open: false,
      color: v === 0 ? tone([0.55, 0.40, 0.12]) : stone(1.1) });
  }
  rubble(0, 0, 0.8, 5, 0.12);
}

function tombStatue(c, v) {
  const { mm, tone, stone, block, rubble } = c;
  block(0, 0, 0, 1.18, 0.18, 1.18, { k: 0.86 });
  block(0, 0.18, 0, 0.92, 0.42, 0.92);
  block(0, 0.6, 0, 1.04, 0.12, 1.04, { k: 1.08 });
  const body = stone(1.04, 0.04);
  mm.cyl({ y: 0.72, r: 0.36, r2: 0.2, h: 0.95, seg: 10, color: body });
  for (let k = 0; k < (c.low ? 0 : 9); k++) {
    const a = k / 9 * Math.PI * 2;
    mm.strut([Math.sin(a) * 0.35, 0.72, Math.cos(a) * 0.35], [Math.sin(a) * 0.18, 1.6, Math.cos(a) * 0.18], 0.045, stone(0.92), 4, 0.02);
  }
  mm.cyl({ y: 1.66, r: 0.21, r2: 0.28, h: 0.36, seg: 9, color: body });
  mm.ball({ x: 0, y: 2.02, z: 0, r: 0.3, sy: 0.42, sz: 0.62, seg: 9, color: body });
  // Hands joined on the hilt of a grounded sword.
  mm.box({ x: 0, y: 0.74, z: 0.4, w: 0.085, h: 0.94, d: 0.045, color: stone(0.75) });
  mm.box({ x: 0, y: 1.66, z: 0.4, w: 0.34, h: 0.065, d: 0.07, color: stone(0.75) });
  mm.box({ x: 0, y: 1.72, z: 0.4, w: 0.065, h: 0.2, d: 0.065, color: stone(0.75) });
  for (const s of [-1, 1]) {
    mm.strut([s * 0.26, 2.0, 0], [s * 0.3, 1.66, 0.14], 0.075, body, 6);
    mm.strut([s * 0.3, 1.66, 0.14], [s * 0.05, 1.8, 0.38], 0.062, body, 6, 0.05);
  }
  if (v === 1) {
    // Headless; the head lies at the foot.
    c.jagged(0, 2.1, 0, 0.1, 3);
    mm.ball({ x: 0.68, y: 0.16, z: 0.5, r: 0.18, seg: 8, rz: 1.1, color: body });
  } else {
    mm.ball({ x: 0, y: 2.29, z: 0.02, r: 0.155, sy: 1.12, seg: 9, color: body });
    mm.cone({ y: 2.33, z: -0.02, r: 0.2, h: 0.3, seg: 8, open: false, color: stone(0.9) });
    if (v === 2) mm.torus({ x: 0, y: 2.42, z: 0.02, R: 0.14, tube: 0.025, rx: Math.PI / 2, color: tone([0.55, 0.40, 0.12]) });
  }
  rubble(0, 0, 0.85, 4, 0.11);
}

function tombDoorway(c, v) {
  const { mm, tone, block, stone, rubble, wall } = c;
  mm.box({ x: 0, y: 0, z: -0.04, w: 1.06, h: 2.02, d: 0.44, color: stone(0.55) });
  for (const s of [-1, 1]) {
    for (let r = 0; r < 6; r++) {
      block(s * 0.7, r * 0.34, 0, 0.4 + (r % 2) * 0.05, 0.315, 0.68);
    }
    mm.cyl({ x: s * 0.5, z: 0.36, y: 0.12, r: 0.1, r2: 0.085, h: 1.84, seg: 9, color: stone(1.1) });
    block(s * 0.5, 0, 0.36, 0.27, 0.12, 0.27, { k: 1.05 });
    block(s * 0.5, 1.96, 0.36, 0.27, 0.1, 0.27, { k: 1.05 });
  }
  block(0, 2.05, 0.04, 1.98, 0.32, 0.88, { k: 1.06, rz: v === 2 ? -0.07 : 0 });
  if (v !== 1) {
    block(0, 2.37, 0.02, 1.66, 0.14, 0.74);
    mm.cone({ y: 2.51, r: 0.62, h: 0.42, seg: 4, sz: 0.5, ry: Math.PI / 4, open: false, color: stone(0.95) });
  } else {
    wall(0.2, 0, 1.2, 0.6, 1, 0.3, 0.4, () => 1);
  }
  mm.torus({ x: 0, y: 2.21, z: 0.49, R: 0.1, tube: 0.026, color: stone(0.7) });
  block(0, 0, 0.5, 1.16, 0.11, 0.3, { k: 0.9 });
  // Half of the stone door, pushed aside.
  if (v !== 0) block(-0.25, 0.02, 0.2, 0.52, v === 2 ? 1.75 : 1.05, 0.11, { k: 0.8, rz: -0.09 });
  rubble(0.3, 0.75, 0.55, 5, 0.12);
}

// ---------- Aqueduct ----------

function pier(c, x, rows, size) {
  if (c.low) {
    // Simplified build: courses merged into one pier (rng draws kept).
    for (let r = 0; r < rows; r++) for (let k = 0; k < 2; k++) c.block(x, 0.34 + r * 0.38, 0, size, 0.35, size / 2, { skip: true });
    c.mm.box({ x, y: 0.34, z: 0, w: size, h: rows * 0.38 - 0.03, d: size, color: c.stone(0.97, 0.03) });
    c.block(x, 0, 0, size + 0.26, 0.34, size + 0.26, { k: 0.85 });
    return;
  }
  for (let r = 0; r < rows; r++) {
    const y = 0.34 + r * 0.38;
    for (const s of [-1, 1]) {
      if (r % 2) c.block(x + s * size / 4, y, 0, size / 2 - 0.03, 0.35, size);
      else c.block(x, y, s * size / 4, size, 0.35, size / 2 - 0.03);
    }
  }
  c.block(x, 0, 0, size + 0.26, 0.34, size + 0.26, { k: 0.85 });
}

function aqueductPillar(c, v) {
  const { block, jagged, rubble } = c;
  const rows = [11, 8, 10][v];
  pier(c, 0, rows, 0.98);
  const top = 0.34 + rows * 0.38;
  block(0, 1.86, 0, 1.16, 0.14, 1.16, { k: 1.08 });
  if (v === 0) {
    block(0, top, 0, 1.28, 0.18, 1.28, { k: 1.08 });
    block(0, top + 0.18, 0, 1.08, 0.3, 1.1);
  } else {
    jagged(0, top, 0, 0.55, 9);
  }
  rubble(0, 0, 1.0, v === 0 ? 5 : 10, 0.18);
}

function aqueductArch(c, v) {
  const { mm, stone, block, rubble } = c;
  for (const s of [-1, 1]) {
    pier(c, s * 1.12, 9, 0.84);
    block(s * 1.1, 3.74, 0, 0.98, 0.16, 1.04, { k: 1.1 });
  }
  const spring = 3.9;
  const R = 0.86;
  const n = 11;
  for (let i = 0; i < n; i++) {
    if (v === 2 && (i === 3 || i === 4)) continue;
    const a = (i + 0.5) / n * Math.PI;
    mm.box({ x: Math.cos(a) * R, cy: spring + Math.sin(a) * R, z: 0,
      w: Math.PI * R / n - 0.015, h: 0.38, d: 0.96, rz: a - Math.PI / 2,
      color: stone(i === 5 ? 1.15 : 1.02) });
  }
  // Spandrels and the water channel on top.
  for (const s of [-1, 1]) {
    for (let r = 0; r < 4; r++) {
      const inner = 0.5 + Math.max(0, 3 - r) * 0.2;
      block(s * (inner + 1.52) / 2, spring + r * 0.28, 0, 1.52 - inner, 0.26, 0.88);
    }
  }
  const deck = 5.04;
  const left = v === 0 ? -1.53 : -1.53;
  const right = v === 0 ? 1.53 : v === 1 ? 0.6 : -0.35;
  for (let x = left; x < right - 0.1; x += 0.51) {
    block(x + 0.255, deck, 0, 0.49, 0.2, 1.06, { k: 1.08 });
    for (const s of [-1, 1]) block(x + 0.255, deck + 0.2, s * 0.43, 0.49, 0.28, 0.18);
  }
  if (v === 2) rubble(0.45, 0.2, 0.55, 9, 0.24);
  rubble(0, 0, 1.4, 5, 0.14);
}

function aqueductBlock(c, v) {
  const { block, rubble, jit, rng } = c;
  block(0, -0.06, 0, 1.55, 0.7, 1.15, { rz: 0.1, ry: 0.3 });
  block(-0.2, 0.62, 0.05, 0.95, 0.52, 0.85, { rz: -0.14 - v * 0.06, ry: 0.55 + jit(0.3) });
  if (v !== 0) block(0.55, 0.55 + rng() * 0.15, -0.25, 0.55, 0.38, 0.55, { rx: jit(0.4), ry: rng(), rz: 0.4 });
  block(0, 0.3, 0, 1.64, 0.07, 1.22, { rz: 0.1, ry: 0.3, k: 1.12 });
  rubble(0, 0, 1.05, 7, 0.17);
}

function aqueductPipe(c, v) {
  const { mm, tone, block, rubble, jit } = c;
  const pieces = v === 0 ? [[0, 1.78, 0]] : [[-0.48, 0.82, jit(0.14)], [0.48, 0.82, 0.18 + jit(0.14)]];
  for (const [z, len, yaw] of pieces) {
    const side = (s) => [s * 0.27 * Math.cos(yaw), z - s * 0.27 * Math.sin(yaw)];
    block(0, 0, z, 0.72, 0.22, len, { ry: yaw, wobble: 0.01 });
    for (const s of [-1, 1]) {
      const p = side(s);
      block(p[0], 0.22, p[1], 0.17, 0.4, len, { ry: yaw, k: 1.08, wobble: 0.01 });
    }
    mm.box({ x: 0, y: 0.22, z, w: 0.36, h: 0.03, d: len - 0.02, ry: yaw, color: tone(v === 1 ? WATER : VOID) });
  }
  rubble(0, 0, 0.75, 6, 0.12);
}

const BUILDERS = {
  temple_column: templeColumn,
  temple_drum: templeDrum,
  temple_altar: templeAltar,
  temple_pediment: templePediment,
  fortress_tower: fortressTower,
  fortress_wall: fortressWall,
  fortress_gate: fortressGate,
  fortress_rubble: fortressRubble,
  village_hut: villageHut,
  village_well: villageWell,
  village_fence: villageFence,
  village_cart: villageCart,
  tomb_sarcophagus: tombSarcophagus,
  tomb_obelisk: tombObelisk,
  tomb_statue: tombStatue,
  tomb_doorway: tombDoorway,
  aqueduct_pillar: aqueductPillar,
  aqueduct_arch: aqueductArch,
  aqueduct_block: aqueductBlock,
  aqueduct_pipe: aqueductPipe
};

// Weathering: damp, grimy foot and patches of moss, mostly on top faces.
function weather(geometry, rng, detail = false) {
  const pos = geometry.attributes.position.array;
  const nor = geometry.attributes.normal.array;
  const col = geometry.attributes.color.array;
  const phase = rng() * 10;
  for (let i = 0; i < pos.length; i += 9) {
    const x = (pos[i] + pos[i + 3] + pos[i + 6]) / 3;
    const y = (pos[i + 1] + pos[i + 4] + pos[i + 7]) / 3;
    const z = (pos[i + 2] + pos[i + 5] + pos[i + 8]) / 3;
    const patch = Math.sin(x * 3.1 + phase) * Math.sin(z * 2.7 + y * 1.9 + phase * 2);
    const up = Math.max(0, nor[i + 1]);
    let moss = Math.max(0, patch - 0.25) * (0.35 + up * 0.75) * Math.max(0.25, 1 - y / 4);
    // Close-up: more moss and dark rain streaks running down the faces.
    let streak = 1;
    if (detail) {
      moss = Math.min(1, moss * 1.35);
      const s = Math.max(0, Math.sin(x * 17 + z * 13 + phase * 3));
      streak = 1 - Math.pow(s, 6) * 0.38 * (1 - up);
    }
    for (let v = 0; v < 9; v += 3) {
      const foot = 0.68 + 0.32 * Math.min(1, Math.max(0, pos[i + v + 1]) / 0.8);
      for (let k = 0; k < 3; k++) {
        col[i + v + k] = (col[i + v + k] * (1 - moss) + MOSS[k] * moss) * foot * streak;
      }
    }
  }
}

// Geometry of one variant of a ruin model, or null for an unknown id.
// lod: false = standard, true / 'close' = close-up (tier 0), 'low' = simplified.
export function buildRuinGeometry(modelId, variant, lod = false) {
  const detail = lod === true || lod === 'close';
  const low = lod === 'low';
  const build = BUILDERS[modelId];
  const model = RuinModels[modelId];
  if (!build || !model) return null;
  let seed = 2166136261;
  for (let i = 0; i < modelId.length; i++) seed = Math.imul(seed ^ modelId.charCodeAt(i), 16777619);
  const c = context(model.color, seed + variant * 7919, detail, low);
  const extra = variant >= BASE_LOOKS ? EXTRA_LOOKS[modelId]?.[variant - BASE_LOOKS] : null;
  (extra || build)(c, extra ? undefined : variant % BASE_LOOKS);
  const mesh = c.mm.build();
  mesh.material.dispose();
  weather(mesh.geometry, c.rng, detail);
  return mesh.geometry;
}
