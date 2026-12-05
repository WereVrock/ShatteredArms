import * as THREE from 'three';
import { TerrainTypes, TerrainType } from '../config/TerrainConfig.js';
import { BiomeList } from '../config/BiomeConfig.js';
import { BiomeVisuals, TERRAIN_TYPE_KEY } from '../config/BiomeVisuals.js';
import { hash2 } from '../sim/TerrainNoise.js';

// What lies beyond the generated terrain, so a map never ends at a visible
// edge:
//   - an apron: flat strips from the terrain's border out to the horizon,
//     coloured like the cells they continue (water continues as sea),
//   - a backdrop: a camera-centred dome painting two layers of distant
//     ridge silhouettes into the fog colour.

const APRON_REACH = 5000;
const SEGMENT = 24; // world units per apron segment along the border
const GRASS_BASE = [0x3f, 0x55, 0x28];

function isWater(t) {
  return t === TerrainType.SHALLOW_WATER || t === TerrainType.DEEP_WATER;
}

// The colour the terrain overlay shows for one cell (without grain).
function cellColor(terrain, ix, iz, out) {
  const idx = iz * terrain.cols + ix;
  const type = terrain.types[idx];
  const biomeId = terrain.biomeGrid ? BiomeList[terrain.biomeGrid[idx]].id : null;
  const visuals = biomeId ? BiomeVisuals[biomeId] : null;
  const ground = visuals && visuals.ground;
  const base = (ground && ground.grass && ground.grass.color) || GRASS_BASE;
  if (isWater(type)) {
    const w = (visuals && visuals.water && visuals.water.deep) || [0x1f, 0x44, 0x58];
    out[0] = w[0]; out[1] = w[1]; out[2] = w[2];
    return true;
  }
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

function buildApron(terrain) {
  const r = terrain.region || terrain.bounds;
  const b = terrain.bounds;
  const cs = terrain.cellSize;
  const pos = [], col = [];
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
      if (cellColor(terrain, ix, iz, tmp)) wet++;
      sum[0] += tmp[0]; sum[1] += tmp[1]; sum[2] += tmp[2];
    }
    color.setRGB(sum[0] / N / 255, sum[1] / N / 255, sum[2] / N / 255, THREE.SRGBColorSpace);
    return wet > N / 2;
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
      vertex(p[0], yp, p[1]); vertex(q[0], yq, q[1]); vertex(Q[0], wet ? yq : 0, Q[1]);
      vertex(p[0], yp, p[1]); vertex(Q[0], wet ? yq : 0, Q[1]); vertex(P[0], wet ? yp : 0, P[1]);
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

function buildBackdrop(terrain) {
  const [height, rough] = SKYLINE[terrain.dominantBiome] || SKYLINE.default;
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
      height: { value: height }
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
      varying vec3 vDir;
      void main() {
        vec3 d = normalize(vDir);
        float e = d.y;
        float u = atan(d.x, d.z) / 6.2831853 + 0.5;
        vec2 r = texture2D(ridges, vec2(u, 0.5)).rg;
        vec3 sky = mix(fogColor * 1.45 + 0.035, skyColor * 0.8, smoothstep(0.0, 0.55, e));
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
    this.apron = buildApron(terrain);
    this.backdrop = buildBackdrop(terrain);
    scene.add(this.apron, this.backdrop);
  }

  // Call before each draw: the dome rides on the camera.
  update(camera) {
    const d = this.backdrop;
    d.position.copy(camera.position);
    d.scale.setScalar(camera.far * 0.9);
    const u = d.material.uniforms;
    const bg = this.scene.background;
    if (bg && bg.isColor) u.skyColor.value.copy(bg);
    if (this.scene.fog) u.fogColor.value.copy(this.scene.fog.color);
  }

  dispose() {
    for (const m of [this.apron, this.backdrop]) {
      this.scene.remove(m);
      m.geometry.dispose();
      m.material.dispose();
    }
    this.backdrop.material.uniforms.ridges.value.dispose();
  }
}
