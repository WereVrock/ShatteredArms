import * as THREE from 'three';
import { TerrainTypes, TerrainType } from '../config/TerrainConfig.js';
import { BiomeList } from '../config/BiomeConfig.js';
import { BiomeVisuals, TERRAIN_TYPE_KEY } from '../config/BiomeVisuals.js';
import { hash2 } from '../sim/TerrainNoise.js';
import { createWaterMaterial, createSimpleWaterMaterial } from './WaterShader.js';
import { biomeWaterColors } from './TerrainWaterView.js';
import { BirdSky } from './BirdSky.js';
import { FarCreatures } from './FarCreatures.js';
import { SettingsStore } from '../ui/settings/SettingsStore.js';

// What lies beyond the generated terrain, so a map never ends at a visible
// edge:
//   - an apron: flat strips from the terrain's border out to the horizon,
//     coloured like the cells they continue (water continues as sea),
//   - a backdrop: a camera-centred dome painting two layers of distant
//     ridge silhouettes into the fog colour.

const APRON_REACH = 5000;
const SEGMENT = 24; // world units per apron segment along the border
// Distance over which a segment's own colour fades into the map-wide ground
// colour; without it every segment streaks to the horizon as a stripe.
const BLEND_REACH = 90;
const GRASS_BASE = [0x3f, 0x55, 0x28];

function isWater(t) {
  return t === TerrainType.SHALLOW_WATER || t === TerrainType.DEEP_WATER;
}

// The colour the terrain overlay shows for one cell (without grain).
function cellColor(terrain, ix, iz, out) {
  const idx = iz * terrain.cols + ix;
  const type = terrain.types[idx];
  // Lava never runs on to the horizon.
  if (isWater(type) && !(terrain.lavaMask && terrain.lavaMask[idx])) return true;
  const biomeId = terrain.biomeGrid ? BiomeList[terrain.biomeGrid[idx]].id : null;
  const visuals = biomeId ? BiomeVisuals[biomeId] : null;
  const ground = visuals && visuals.ground;
  const base = (ground && ground.grass && ground.grass.color) || GRASS_BASE;
  const def = TerrainTypes[type];
  let color = def.color, alpha = def.alpha;
  const o = ground && ground[TERRAIN_TYPE_KEY[type]];
  if (o) {
    color = o.color || color;
    if (typeof o.alpha === 'number') alpha = o.alpha;
  }
  for (let k = 0; k < 3; k++) out[k] = base[k] + (color[k] - base[k]) * alpha;
  return false;
}

// Only open sea and rivers run on to the horizon; a pond that happens to
// touch the border does not. Wet samples (of 8) a segment needs:
const WET_SAMPLES = 7;
const RIVER_WET_SAMPLES = 4;

function buildApron(terrain) {
  const r = terrain.region || terrain.bounds;
  const b = terrain.bounds;
  const cs = terrain.cellSize;
  const pos = [], col = [], sea = [];
  const tmp = [0, 0, 0], sum = [0, 0, 0];
  const color = new THREE.Color();

  // Average colour of a few cells just inside the border at (x, z).
  const sample = (x, z, nx, nz) => {
    sum[0] = sum[1] = sum[2] = 0;
    let wet = 0;
    const N = 8;
    for (let k = 0; k < N; k++) {
      const depth = 3 + k * 7;
      const px = x - nx * depth, pz = z - nz * depth;
      const ix = Math.max(0, Math.min(terrain.cols - 1, Math.floor((px - b.minX) / cs)));
      const iz = Math.max(0, Math.min(terrain.rows - 1, Math.floor((pz - b.minZ) / cs)));
      if (cellColor(terrain, ix, iz, tmp)) { wet++; continue; }
      sum[0] += tmp[0]; sum[1] += tmp[1]; sum[2] += tmp[2];
    }
    const n = N - wet;
    if (n) color.setRGB(sum[0] / n / 255, sum[1] / n / 255, sum[2] / n / 255, THREE.SRGBColorSpace);
    else color.setRGB(GRASS_BASE[0] / 255, GRASS_BASE[1] / 255, GRASS_BASE[2] / 255, THREE.SRGBColorSpace);
    return wet >= (terrain.dominantBiome === 'river' ? RIVER_WET_SAMPLES : WET_SAMPLES);
  };

  const vertex = (x, y, z) => { pos.push(x, y, z); col.push(color.r, color.g, color.b); };

  // side: [start, end, outward normal]
  const sides = [
    [[r.minX, r.minZ], [r.maxX, r.minZ], [0, -1]],
    [[r.maxX, r.maxZ], [r.minX, r.maxZ], [0, 1]],
    [[r.minX, r.maxZ], [r.minX, r.minZ], [-1, 0]],
    [[r.maxX, r.minZ], [r.maxX, r.maxZ], [1, 0]]
  ];
  const spread = (APRON_REACH + (r.maxX - r.minX) / 2) / ((r.maxX - r.minX) / 2);
  const cx = (r.minX + r.maxX) / 2, cz = (r.minZ + r.maxZ) / 2;
  // Average dry ground colour all along the border.
  const mean = new THREE.Color(0, 0, 0);
  let dry = 0;
  for (const [a, c, n] of sides) {
    for (let f = 0.05; f < 1; f += 0.1) {
      if (!sample(a[0] + (c[0] - a[0]) * f, a[1] + (c[1] - a[1]) * f, n[0], n[1])) {
        mean.add(color);
        dry++;
      }
    }
  }
  if (dry) mean.multiplyScalar(1 / dry);

  for (const [a, c, n] of sides) {
    const len = Math.hypot(c[0] - a[0], c[1] - a[1]);
    const count = Math.ceil(len / SEGMENT);
    for (let i = 0; i < count; i++) {
      const p = [], q = [];
      for (const [f, out] of [[i / count, p], [(i + 1) / count, q]]) {
        out[0] = a[0] + (c[0] - a[0]) * f;
        out[1] = a[1] + (c[1] - a[1]) * f;
      }
      const wet = sample((p[0] + q[0]) / 2, (p[1] + q[1]) / 2, n[0], n[1]);
      const y = p0 => wet ? (terrain.waterLevel || 0) + 0.03 : terrain.heightAt(p0[0], p0[1]) - 0.02;
      const far = p0 => [cx + (p0[0] - cx) * spread, cz + (p0[1] - cz) * spread];
      const yp = y(p), yq = y(q), P = far(p), Q = far(q);
      const near = BLEND_REACH / APRON_REACH;
      const mid = (p0, P0) => [p0[0] + (P0[0] - p0[0]) * near, p0[1] + (P0[1] - p0[1]) * near];
      if (wet) {
        for (const pt of [p, q, Q, p, Q, P]) sea.push(pt[0], yp, pt[1]);
        continue;
      }
      const m = mid(p, P), k = mid(q, Q);
      const ym = 0, yk = 0;
      const own = color.clone(), away = dry ? mean : own;
      const v = (pt, h, tint) => { color.copy(tint); vertex(pt[0], h, pt[1]); };
      v(p, yp, own); v(q, yq, own); v(k, yk, away);
      v(p, yp, own); v(k, yk, away); v(m, ym, away);
      v(m, ym, away); v(k, yk, away); v(Q, yk, away);
      v(m, ym, away); v(Q, yk, away); v(P, ym, away);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  const nor = new Float32Array(pos.length);
  for (let i = 1; i < nor.length; i += 3) nor[i] = 1;
  geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  return { mesh, sea };
}

// The water strips use the water shader itself, as endless deep water, so
// they join the near water without a change of colour.
function buildSea(terrain, pos) {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('aWater', new THREE.Float32BufferAttribute(new Float32Array(pos.length / 3 * 2).fill(1), 2));
  const effects = SettingsStore.get().waterEffects !== false;
  const make = effects ? createWaterMaterial : createSimpleWaterMaterial;
  const mat = make(biomeWaterColors(terrain));
  mat.side = THREE.DoubleSide;
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = 2;
  if (effects) mesh.onBeforeRender = () => { mat.uniforms.uTime.value = performance.now() * 0.001; };
  return mesh;
}

// Height of the silhouette noise ring: periodic in azimuth.
function ridgeTable(seed, roughness) {
  const size = 512;
  const data = new Uint8Array(size * 4);
  const noise = (i, period) => {
    const f = (i / size) * period;
    const i0 = Math.floor(f), t = f - i0, s = t * t * (3 - 2 * t);
    return hash2(i0 % period, seed, 91) * (1 - s) + hash2((i0 + 1) % period, seed, 91) * s;
  };
  for (let i = 0; i < size; i++) {
    for (let layer = 0; layer < 2; layer++) {
      const o = layer * 17;
      const j = (i + o * 11) % size;
      const v = noise(j, 11) * 0.6 + noise(j, 29) * 0.28 + noise(j, 83) * 0.12 * roughness;
      data[i * 4 + layer] = Math.round(Math.min(1, v) * 255);
    }
    data[i * 4 + 3] = 255;
  }
  const tex = new THREE.DataTexture(data, size, 1, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.magFilter = tex.minFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

// Ridge height (radians of elevation) and ruggedness per dominant biome.
const SKYLINE = {
  highland: [0.13, 1], volcanic: [0.12, 1], wasteland: [0.07, 0.8],
  arid: [0.05, 0.2], oasis: [0.04, 0.2], steppes: [0.035, 0.2],
  seaside: [0.015, 0.2], marsh: [0.03, 0.4], default: [0.065, 0.7]
};

// Far landmark types (see landmarkShape): 0 castle, 1 wizard tower, 2 spires, 3 floating isle,
// 4 windmill, 5 pagoda, 6 village + church, 7 stepped pyramid, 8 lighthouse, 9 colonnade ruin,
// 10 twin-tower cathedral. Each biome draws from its own fitting set.
const LANDMARK_POOL = {
  highland: [0, 1, 2, 3, 6, 10], volcanic: [0, 1, 2, 9, 3], wasteland: [0, 1, 9, 2, 3],
  arid: [7, 9, 5, 1, 0], oasis: [7, 9, 5, 6, 1], steppes: [4, 6, 0, 10, 1],
  seaside: [8, 6, 4, 0, 10], marsh: [1, 6, 4, 9, 2],
  default: [0, 1, 2, 3, 4, 5, 6, 10]
};

// Per-map weather: each map gets its own cloud pattern, cover and mix of
// cumulus / cirrus / stratus, seeded so a map always looks the same.
const CLOUD_MOOD = { // biases added to the kind-patchwork; cover shifts thresholds
  volcanic: { st: 0.25, cover: 0.08 }, wasteland: { st: 0.2, cover: 0.05 },
  marsh: { st: 0.2, cover: 0.05 }, highland: { cu: 0.08, cover: 0.03 },
  arid: { ci: 0.15, cover: -0.1 }, oasis: { ci: 0.1, cover: -0.08 }
};
function cloudSettings(terrain) {
  let s = Number(terrain.seed);
  if (!Number.isFinite(s)) {
    s = 0;
    for (const ch of String(terrain.dominantBiome || '')) s = (s * 31 + ch.charCodeAt(0)) | 0;
  }
  const rnd = k => hash2(Math.floor(s) | 0, k, 313);
  const m = CLOUD_MOOD[terrain.dominantBiome] || {};
  // Rare far landmarks (castle, tower, spires, floating isle): about a third of
  // maps have one, a tenth have two. Each is [azimuth turns, size, type].
  // z = type + variant (0..0.29: a variant above 0.15 mirrors the building).
  const pool = LANDMARK_POOL[terrain.dominantBiome] || LANDMARK_POOL.default;
  const landmarks = [new THREE.Vector3(0, 1, -1), new THREE.Vector3(0, 1, -1)];
  const make = (i, k) => landmarks[i].set(
    rnd(k), 0.0035 + rnd(k + 1) * 0.002,
    pool[Math.floor(rnd(k + 2) * pool.length) % pool.length] + rnd(k + 20) * 0.29);
  if (rnd(10) > 0.68) {
    make(0, 11);
    if (rnd(14) > 0.7) make(1, 15);
  }
  return {
    landmarks,
    a: rnd(1), b: rnd(2),
    wind: rnd(7) * Math.PI * 2, speed: 0.007 + rnd(8) * 0.006, // pattern units / s
    cu: (rnd(3) - 0.5) * 0.3 + 0.06 + (m.cu || 0),
    ci: (rnd(4) - 0.5) * 0.3 + (m.ci || 0),
    st: (rnd(5) - 0.5) * 0.3 + (m.st || 0),
    cover: (rnd(6) - 0.5) * 0.14 + (m.cover || 0)
  };
}

function buildBackdrop(terrain) {
  const [height, rough] = SKYLINE[terrain.dominantBiome] || SKYLINE.default;
  const cs = cloudSettings(terrain);
  // Open sea has no hills behind it.
  const SEA_DIRS = [[0, -1], [0, 1], [-1, 0], [1, 0]];
  const seaDir = terrain.sea ? SEA_DIRS[terrain.sea.side] : [0, 0];
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      ridges: { value: ridgeTable(7, rough) },
      fogColor: { value: new THREE.Color() },
      skyColor: { value: new THREE.Color() },
      seaDir: { value: new THREE.Vector2(seaDir[0], seaDir[1]) },
      height: { value: height },
      time: { value: 0 },
      cloudOff: { value: new THREE.Vector2(cs.a * 40, cs.b * 40) },
      landmark: { value: cs.landmarks },
      cloudWind: { value: new THREE.Vector2(Math.cos(cs.wind) * cs.speed, Math.sin(cs.wind) * cs.speed) },
      cloudMood: { value: new THREE.Vector3(cs.cu, cs.ci, cs.st) },
      cloudCover: { value: cs.cover }
    },
    vertexShader: `
      varying vec3 vDir;
      void main() {
        vDir = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      uniform sampler2D ridges;
      uniform vec3 fogColor;
      uniform vec3 skyColor;
      uniform float height;
      uniform vec2 seaDir;
      uniform float time;
      uniform vec2 cloudOff;
      uniform vec2 cloudWind;
      uniform vec3 landmark[2];
      uniform vec3 cloudMood;
      uniform float cloudCover;
      varying vec3 vDir;
      float h21(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }
      float vnoise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(h21(i), h21(i + vec2(1.0, 0.0)), f.x),
                   mix(h21(i + vec2(0.0, 1.0)), h21(i + vec2(1.0, 1.0)), f.x), f.y);
      }
      float fbm(vec2 p) {
        float s = 0.0, a = 0.5;
        for (int k = 0; k < 4; k++) { s += a * vnoise(p); p = p * 2.03 + 11.7; a *= 0.5; }
        return s;
      }
      // Soft-edged interval and shapes for the landmarks (local units, y up from the ridge).
      float rng(float v, float a, float b, float aa) {
        return smoothstep(a - aa, a + aa, v) * (1.0 - smoothstep(b - aa, b + aa, v));
      }
      float box(float x, float y, float x0, float x1, float y0, float y1, float aa) {
        return rng(x, x0, x1, aa) * rng(y, y0, y1, aa);
      }
      float roof(float x, float y, float cx, float hw, float y0, float h, float aa) {
        float w = hw * (1.0 - (y - y0) / h);
        return rng(y, y0, y0 + h, aa) * (1.0 - smoothstep(w - aa, w + aa, abs(x - cx)));
      }
      // A bar of half length len and half width w, centred at (cx, cy), turned by angle a.
      float bar(float x, float y, float cx, float cy, float a, float len, float w, float aa) {
        float c = cos(a), s = sin(a);
        float dx = x - cx, dy = y - cy;
        return box(dx * c + dy * s, -dx * s + dy * c, -len, len, -w, w, aa);
      }
      // A tapering tower: half width hb at the foot, ht at height h.
      float taper(float x, float y, float cx, float hb, float ht, float h, float aa) {
        float hw = mix(hb, ht, clamp(y / h, 0.0, 1.0));
        return rng(y, 0.0, h, aa) * (1.0 - smoothstep(hw - aa, hw + aa, abs(x - cx)));
      }
      float landmarkShape(float x, float y, float type, float aa) {
        float m = 0.0;
        if (type > 3.5) {
          if (type < 4.5) {
            // Windmill: tapering body, cap, two crossed sails.
            m = max(m, taper(x, y, 0.0, 0.95, 0.55, 3.4, aa));
            m = max(m, roof(x, y, 0.0, 0.75, 3.4, 1.0, aa));
            m = max(m, bar(x, y, 0.0, 3.6, 0.5, 2.9, 0.16, aa));
            m = max(m, bar(x, y, 0.0, 3.6, 2.07, 2.9, 0.16, aa));
            m = max(m, box(x, y, -1.5, -0.95, 0.0, 0.8, aa) + roof(x, y, -1.22, 0.45, 0.8, 0.5, aa));
          } else if (type < 5.5) {
            // Pagoda: five stacked tiers, each with a wide upturned eave, and a spire.
            m = max(m, box(x, y, -1.7, 1.7, 0.0, 0.4, aa));
            for (int i = 0; i < 5; i++) {
              float fi = float(i);
              float y0 = 0.4 + fi * 1.45;
              float hw = 1.45 - fi * 0.24;
              m = max(m, box(x, y, -hw * 0.62, hw * 0.62, y0, y0 + 0.95, aa));
              m = max(m, roof(x, y, 0.0, hw * 1.25, y0 + 0.95, 0.5, aa));
            }
            m = max(m, box(x, y, -0.07, 0.07, 8.6, 10.6, aa));
          } else if (type < 6.5) {
            // Village: a huddle of small roofed houses around a church spire.
            m = max(m, box(x, y, -2.5, -1.7, 0.0, 0.8, aa) + roof(x, y, -2.1, 0.55, 0.8, 0.6, aa));
            m = max(m, box(x, y, -1.5, -0.6, 0.0, 1.1, aa) + roof(x, y, -1.05, 0.65, 1.1, 0.8, aa));
            m = max(m, box(x, y, -0.35, 0.35, 0.0, 2.3, aa) + roof(x, y, 0.0, 0.5, 2.3, 2.2, aa));
            m = max(m, box(x, y, 0.65, 1.4, 0.0, 0.9, aa) + roof(x, y, 1.02, 0.55, 0.9, 0.6, aa));
            m = max(m, box(x, y, 1.65, 2.5, 0.0, 0.7, aa) + roof(x, y, 2.07, 0.55, 0.7, 0.5, aa));
            m = min(m, 1.0);
          } else if (type < 7.5) {
            // Stepped pyramid with a little shrine on top.
            for (int i = 0; i < 4; i++) {
              float fi = float(i);
              m = max(m, box(x, y, -(2.6 - fi * 0.6), 2.6 - fi * 0.6, fi * 0.95, fi * 0.95 + 0.95, aa));
            }
            m = max(m, box(x, y, -0.4, 0.4, 3.8, 4.5, aa));
            m = max(m, roof(x, y, 0.0, 0.5, 4.5, 0.5, aa));
          } else if (type < 8.5) {
            // Lighthouse: tall taper, gallery, lamp room, cap, and a keeper's cottage.
            m = max(m, taper(x, y, 0.0, 0.7, 0.42, 6.0, aa));
            m = max(m, box(x, y, -0.62, 0.62, 6.0, 6.25, aa));
            m = max(m, box(x, y, -0.32, 0.32, 6.25, 7.1, aa));
            m = max(m, roof(x, y, 0.0, 0.46, 7.1, 0.9, aa));
            m = max(m, box(x, y, 0.95, 2.1, 0.0, 0.9, aa) + roof(x, y, 1.52, 0.7, 0.9, 0.55, aa));
            m = min(m, 1.0);
          } else if (type < 9.5) {
            // Colonnade ruin: broken columns of uneven height, a half-fallen lintel.
            m = max(m, box(x, y, -2.8, 2.8, 0.0, 0.3, aa));
            for (int i = 0; i < 7; i++) {
              float fi = float(i);
              float cx = -2.4 + fi * 0.8;
              float h = 3.6 - 2.6 * fract(sin(fi * 12.9898 + 1.7) * 43758.5);
              m = max(m, box(x, y, cx - 0.17, cx + 0.17, 0.0, h, aa));
            }
            m = max(m, box(x, y, -1.9, 0.5, 3.6, 4.0, aa));
          } else {
            // Cathedral: long nave under a steep roof, twin towers, a slim spire between.
            m = max(m, box(x, y, -2.7, 2.7, 0.0, 2.2, aa));
            m = max(m, roof(x, y, 0.0, 2.2, 2.2, 1.1, aa));
            for (int s = 0; s < 2; s++) {
              float cx = s == 0 ? -1.7 : 1.7;
              m = max(m, box(x, y, cx - 0.6, cx + 0.6, 0.0, 5.0, aa));
              m = max(m, roof(x, y, cx, 0.8, 5.0, 2.4, aa));
            }
            m = max(m, box(x, y, -0.1, 0.1, 3.2, 4.4, aa) + roof(x, y, 0.0, 0.3, 4.4, 1.8, aa));
            m = min(m, 1.0);
          }
          return clamp(m, 0.0, 1.0);
        }
        if (type < 0.5) {
          // Castle: keep with battlements, two roofed corner towers, curtain walls, a spire.
          float cren = step(fract(x * 2.2 + 0.1), 0.55);
          m = max(m, box(x, y, -1.0, 1.0, 0.0, 3.0, aa));
          m = max(m, box(x, y, -1.0, 1.0, 3.0, 3.45, aa) * cren);
          m = max(m, box(x, y, -1.8, 1.8, 0.0, 1.7, aa));
          for (int s = 0; s < 2; s++) {
            float cx = s == 0 ? -2.2 : 2.2;
            m = max(m, box(x, y, cx - 0.55, cx + 0.55, 0.0, 4.2, aa));
            m = max(m, roof(x, y, cx, 0.8, 4.2, 1.7, aa));
          }
          m = max(m, box(x, y, -0.3, 0.3, 3.0, 5.0, aa));
          m = max(m, roof(x, y, 0.0, 0.45, 5.0, 1.5, aa));
        } else if (type < 1.5) {
          // Wizard's tower: a tall shaft, a fat top room, a pointed hat.
          m = max(m, box(x, y, -0.45, 0.45, 0.0, 6.4, aa));
          m = max(m, box(x, y, -0.85, 0.85, 6.0, 7.3, aa));
          m = max(m, roof(x, y, 0.0, 1.05, 7.3, 2.4, aa));
        } else if (type < 2.5) {
          // Spires: a low hall with three needle towers.
          m = max(m, box(x, y, -1.9, 1.9, 0.0, 1.3, aa));
          m = max(m, box(x, y, -1.2, -0.6, 0.0, 4.5, aa) + roof(x, y, -0.9, 0.5, 4.5, 3.2, aa));
          m = max(m, box(x, y, -0.3, 0.3, 0.0, 6.0, aa) + roof(x, y, 0.0, 0.5, 6.0, 3.4, aa));
          m = max(m, box(x, y, 0.7, 1.3, 0.0, 4.0, aa) + roof(x, y, 1.0, 0.5, 4.0, 2.6, aa));
          m = min(m, 1.0);
        } else {
          // Floating island with a tower on top.
          float t = clamp((y - 4.0) / 1.9, 0.0, 1.0);
          m = max(m, rng(y, 4.0, 5.9, aa) * (1.0 - smoothstep(1.9 * t - aa, 1.9 * t + aa, abs(x))));
          m = max(m, box(x, y, -0.35, 0.35, 5.8, 7.8, aa));
          m = max(m, roof(x, y, 0.0, 0.7, 7.8, 1.8, aa));
        }
        return clamp(m, 0.0, 1.0);
      }
      void main() {
        vec3 d = normalize(vDir);
        float e = d.y;
        float u = atan(d.x, d.z) / 6.2831853 + 0.5;
        vec2 r = texture2D(ridges, vec2(u, 0.5)).rg;
        vec3 sky = mix(fogColor * 1.45 + 0.035, skyColor * 0.8, smoothstep(0.0, 0.55, e));
        // Clouds: fbm noise on a flat layer high above, drifting with the wind.
        if (e > 0.0) {
          vec2 base = d.xz / (e + 0.12) * 1.6 + cloudOff;
          // One steady wind; higher layers (cirrus) run faster, low stratus slower.
          vec2 cp = base + cloudWind * time;
          // Clouds also slowly grow and thin out as they travel (domain warp over time).
          vec2 warp = vec2(fbm(cp * 0.7 + time * 0.006), fbm(cp * 0.7 + 9.0 - time * 0.005)) - 0.5;
          vec2 cpc = cp + warp * 0.9;
          // Which kind of cloud sits where: a slow patchwork, tilted by the map's mood.
          float m = fbm(cp * 0.22 + 31.0);
          float wCu = smoothstep(0.30, 0.55, m + cloudMood.x);
          float wCi = smoothstep(0.55, 0.30, m + cloudMood.y) * (1.0 - wCu * 0.6);
          float wSt = smoothstep(0.55, 0.75, m + cloudMood.z);
          float lum = clamp(dot(sky, vec3(0.333)) * 2.0, 0.25, 1.0);
          vec3 white = sky * 0.5 + vec3(0.55) * lum;
          vec3 grey = sky * 0.55 + vec3(0.22) * lum;
          float horizon = smoothstep(0.0, 0.22, e);
          // Cumulus: puffy heaps with clear gaps and greyer bellies.
          float nCu = fbm(cpc) * 0.65 + fbm(cpc * 2.3 + 7.0) * 0.35;
          float cCu = smoothstep(0.44 - cloudCover, 0.66 - cloudCover, nCu);
          vec3 colCu = mix(white, grey, 0.45 * smoothstep(0.6, 0.9, nCu));
          // Cirrus: thin streaks stretched along the wind.
          vec2 cpHi = base + cloudWind * time * 1.7;
          vec2 sp = vec2(cpHi.x * 0.35 + cpHi.y * 0.1, cpHi.y * 2.6);
          float nCi = fbm(sp + 3.0) * 0.7 + fbm(sp * 2.1 + 17.0) * 0.3;
          float cCi = smoothstep(0.50 - cloudCover * 0.5, 0.80, nCi) * 0.55;
          // Stratus: a wide, flat, grey blanket with soft holes.
          float nSt = fbm((base + cloudWind * time * 0.6 + warp * 0.5) * 0.55 + 55.0);
          float cSt = smoothstep(0.38 - cloudCover, 0.68 - cloudCover, nSt) * 0.8;
          sky = mix(sky, white, cCi * wCi * horizon);
          sky = mix(sky, colCu, cCu * wCu * 0.88 * horizon);
          sky = mix(sky, grey * 1.04, cSt * wSt * horizon);
        }
        // Landmarks: a castle, tower or fantasy spire far off, standing on the far ridge.
        // Drawn before the ridges so the ridge hides their feet; hazy, like the ridge.
        for (int k = 0; k < 2; k++) {
          vec3 lm = landmark[k]; // x: azimuth (turns), y: size (radians per unit), z: type (-1 none)
          if (lm.z < -0.5) continue;
          float dx = u - lm.x; dx -= floor(dx + 0.5);
          if (abs(dx) > 0.02) continue;
          float ang = (lm.x - 0.5) * 6.2831853;
          float lopen = smoothstep(0.15, 0.6, dot(vec2(sin(ang), cos(ang)), seaDir));
          if (lopen > 0.5) continue;
          vec2 lr = texture2D(ridges, vec2(lm.x, 0.5)).rg;
          float base = height * (0.35 + lr.r) * (1.0 - lopen) - 0.002;
          float x = dx * 6.2831853 / lm.y;
          if (fract(lm.z) > 0.15) x = -x; // mirrored variant
          float y = (e - base) / lm.y;
          float aa = max(fwidth(e) / lm.y, 0.02);
          float m = landmarkShape(x, y, floor(lm.z), aa);
          vec3 farCol = mix(fogColor * 0.86, sky, 0.22);
          // Atmospheric perspective: further than the far ridge, so no darker than it
          // and hazed back towards the sky. Only a whisper of contrast is left.
          vec3 lmCol = mix(farCol * 0.95, sky, 0.3);
          sky = mix(sky, lmCol, m * 0.85);
        }
        float open = smoothstep(0.15, 0.6, dot(normalize(d.xz + 1e-5), seaDir));
        float farTop = height * (0.35 + r.r) * (1.0 - open) - open * 0.02;
        float nearTop = height * 0.62 * (0.2 + r.g) * (1.0 - open) - open * 0.02;
        vec3 col = sky;
        col = mix(col, mix(fogColor * 0.86, sky, 0.22), 1.0 - smoothstep(farTop - 0.002, farTop + 0.002, e));
        col = mix(col, fogColor * 0.7, 1.0 - smoothstep(nearTop - 0.002, nearTop + 0.002, e));
        // Haze: the foot of every ridge melts into the fog.
        col = mix(fogColor, col, smoothstep(-0.004, 0.035, e));
        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }`
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 24), mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = -100;
  return mesh;
}

export class HorizonView {
  constructor(scene, terrain) {
    this.scene = scene;
    const { mesh, sea } = buildApron(terrain);
    this.apron = mesh;
    this.sea = sea.length ? buildSea(terrain, sea) : null;
    this.backdrop = buildBackdrop(terrain);
    this.birds = new BirdSky(scene, terrain);
    this.far = new FarCreatures(scene, terrain);
    this._birdT = performance.now();
    scene.add(this.apron, this.backdrop);
    if (this.sea) scene.add(this.sea);
  }

  // Call before each draw: the dome rides on the camera.
  update(camera) {
    const d = this.backdrop;
    d.position.copy(camera.position);
    d.scale.setScalar(camera.far * 0.9);
    const u = d.material.uniforms;
    u.time.value = performance.now() * 0.001;
    const bg = this.scene.background;
    if (bg && bg.isColor) u.skyColor.value.copy(bg);
    if (this.scene.fog) u.fogColor.value.copy(this.scene.fog.color);
    const t = performance.now();
    // Clamped so a stalled or hidden tab does not teleport the flocks.
    const dt = Math.min(0.1, (t - this._birdT) / 1000);
    this._birdT = t;
    const fogColor = this.scene.fog && this.scene.fog.color;
    this.birds.update(dt, t * 0.001, fogColor);
    this.far.update(dt, t * 0.001, camera, fogColor);
  }

  dispose() {
    this.birds.dispose();
    this.far.dispose();
    for (const m of [this.apron, this.backdrop, this.sea]) {
      if (!m) continue;
      this.scene.remove(m);
      m.geometry.dispose();
      m.material.dispose();
    }
    this.backdrop.material.uniforms.ridges.value.dispose();
  }
}
