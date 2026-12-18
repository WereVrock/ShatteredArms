import * as THREE from 'three';
import { TerrainType } from '../config/TerrainConfig.js';
import { BiomeList } from '../config/BiomeConfig.js';
import { BiomeVisuals } from '../config/BiomeVisuals.js';
import { hash2 } from '../sim/TerrainNoise.js';

// Close-up surface patterns of the ground and the mask that says where each
// one applies. Both are sampled by the shader of TerrainSurfaceView.
//
// Detail texture (tiling), one pattern per channel:
//   R soft grain   G sand ripples   B mud blotches   A pebbles / cracked stone
// Mask texture (one texel per terrain cell): R mud, G sand, B rocky, A cobbles.

const SIZE = 256;
let detailData = null;

const smooth = (t) => t * t * (3 - 2 * t);
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

// Value noise that repeats after `freq` lattice cells; u, v in 0..1.
function wrapNoise(u, v, freq, seed) {
  const x = u * freq;
  const y = v * freq;
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const x0 = ((ix % freq) + freq) % freq;
  const y0 = ((iy % freq) + freq) % freq;
  const x1 = (x0 + 1) % freq;
  const y1 = (y0 + 1) % freq;
  const fx = smooth(x - ix);
  const fy = smooth(y - iy);
  const a = hash2(x0, y0, seed);
  const b = hash2(x1, y0, seed);
  const c = hash2(x0, y1, seed);
  const d = hash2(x1, y1, seed);
  return a + (b - a) * fx + (c - a + (a - b - c + d) * fx) * fy;
}

// Rounded stones with dark joints, repeating after `n` stones per tile.
function stones(u, v, n, seed) {
  const x = u * n;
  const y = v * n;
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  let d1 = 9;
  let d2 = 9;
  let tone = 0;
  for (let j = -1; j <= 1; j++) {
    for (let i = -1; i <= 1; i++) {
      const cx = ((ix + i) % n + n) % n;
      const cy = ((iy + j) % n + n) % n;
      const px = ix + i + 0.15 + hash2(cx, cy, seed) * 0.7;
      const py = iy + j + 0.15 + hash2(cx, cy, seed + 1) * 0.7;
      const d = Math.hypot(px - x, py - y);
      if (d < d1) {
        d2 = d1;
        d1 = d;
        tone = hash2(cx, cy, seed + 2);
      } else if (d < d2) {
        d2 = d;
      }
    }
  }
  const joint = smooth(clamp01((d2 - d1) / 0.22));
  return joint * (0.62 + tone * 0.38);
}

function detailPixels() {
  if (detailData) return detailData;
  const data = new Uint8Array(SIZE * SIZE * 4);
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const u = x / SIZE;
      const v = y / SIZE;
      const grain = wrapNoise(u, v, 12, 41) * 0.45 + wrapNoise(u, v, 28, 42) * 0.35 +
        wrapNoise(u, v, 64, 43) * 0.2;

      // Wind ripples: long soft windward side, short sharp lee side.
      const warp = (wrapNoise(u, v, 4, 51) - 0.5) * 1.5 + (wrapNoise(u, v, 9, 52) - 0.5) * 0.5;
      const phase = ((v * 7 + u * 2 + warp) % 1 + 1) % 1;
      const wave = phase < 0.72 ? smooth(phase / 0.72) : smooth((1 - phase) / 0.28);
      const ripple = wave * 0.8 + wrapNoise(u, v, 40, 53) * 0.2;

      const blotch = wrapNoise(u, v, 4, 61) * 0.55 + wrapNoise(u, v, 9, 62) * 0.3 +
        wrapNoise(u, v, 21, 63) * 0.15;

      const wu = u + (wrapNoise(u, v, 11, 71) - 0.5) * 0.045;
      const wv = v + (wrapNoise(u, v, 11, 72) - 0.5) * 0.045;
      const stone = stones(wu, wv, 9, 73) * 0.85 + wrapNoise(u, v, 48, 76) * 0.15;

      const i = (y * SIZE + x) * 4;
      data[i] = grain * 255;
      data[i + 1] = ripple * 255;
      data[i + 2] = blotch * 255;
      data[i + 3] = stone * 255;
    }
  }
  detailData = data;
  return data;
}

export function buildDetailTexture() {
  const tex = new THREE.DataTexture(detailPixels(), SIZE, SIZE, THREE.RGBAFormat);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

// Dry ground this many cells from lava is lit by it.
const LAVA_LIGHT_CELLS = 4;

// Fills G (light of nearby lava) and B (runnels of lava down the volcano).
function paintLavaLight(data, terrain, ix0, iz0, w, h) {
  const lava = terrain.lavaMask;
  if (!lava) return;
  const n = LAVA_LIGHT_CELLS;
  for (let z = 0; z < h; z++) {
    for (let x = 0; x < w; x++) {
      const idx = (iz0 + z) * terrain.cols + ix0 + x;
      if (terrain.runnelMask && terrain.runnelMask[idx]) data[(z * w + x) * 4 + 2] = 255;
      if (!lava[idx] || terrain.types[idx] === TerrainType.ROAD_STONE) continue;
      for (let dz = -n; dz <= n; dz++) {
        for (let dx = -n; dx <= n; dx++) {
          const px = x + dx, pz = z + dz;
          if (px < 0 || pz < 0 || px >= w || pz >= h) continue;
          const v = Math.max(0, 1 - Math.hypot(dx, dz) / (n + 1)) * 255;
          const k = (pz * w + px) * 4 + 1;
          if (v > data[k]) data[k] = v;
        }
      }
    }
  }
}

// R = cell belongs to a biome with glowing ground (BiomeVisuals.embers).
export function buildEmberMaskTexture(terrain, ix0, iz0, w, h) {
  const data = new Uint8Array(w * h * 4);
  const grid = terrain.biomeGrid;
  paintLavaLight(data, terrain, ix0, iz0, w, h);
  if (grid) {
    for (let z = 0; z < h; z++) {
      for (let x = 0; x < w; x++) {
        const idx = (iz0 + z) * terrain.cols + ix0 + x;
        const v = BiomeVisuals[BiomeList[grid[idx]].id];
        const type = terrain.types[idx];
        // Never on roads: they stay readable.
        if (v && v.embers && type !== TerrainType.ROAD && type !== TerrainType.ROAD_STONE) {
          data[(z * w + x) * 4] = 255;
        }
      }
    }
  }
  const tex = new THREE.DataTexture(data, w, h, THREE.RGBAFormat);
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

// Mask over the cells [ix0, ix0+w) x [iz0, iz0+h) of the terrain.
export function buildSurfaceMaskTexture(terrain, ix0, iz0, w, h) {
  const data = new Uint8Array(w * h * 4);
  for (let z = 0; z < h; z++) {
    for (let x = 0; x < w; x++) {
      const ci = (iz0 + z) * terrain.cols + ix0 + x;
      // Deck over water: the slab model covers it, the river bed shows no cobbles.
      const type = terrain.bridgeWet && terrain.bridgeWet[ci] ? TerrainType.SHALLOW_WATER : terrain.types[ci];
      const channel = type === TerrainType.MUD ? 0
        : type === TerrainType.SAND ? 1
          : type === TerrainType.ROCKY ? 2
            : type === TerrainType.ROAD_STONE ? 3
              : (type === TerrainType.VOLCANO || type === TerrainType.CLIFF) ? 2 : -1;
      if (channel >= 0) data[(z * w + x) * 4 + channel] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, w, h, THREE.RGBAFormat);
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}

// Where nobody can go: blocked cells (water, cliff) and ground cut off from the
// armies (a plateau no ramp reaches, a lake island). Red channel, same cell
// window as the surface mask; the contour lines read it (TerrainSurfaceView).
export function buildReachMaskTexture(terrain, ix0, iz0, w, h) {
  const data = new Uint8Array(w * h * 4);
  for (let z = 0; z < h; z++) {
    for (let x = 0; x < w; x++) {
      const cx = ix0 + x, cz = iz0 + z;
      const type = terrain.types[cz * terrain.cols + cx];
      const cut = terrain._blockedType[type] === 1 ||
        !terrain.isReachable(terrain.cellCenterX(cx), terrain.cellCenterZ(cz));
      if (cut) data[(z * w + x) * 4] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, w, h, THREE.RGBAFormat);
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}
