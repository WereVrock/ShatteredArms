import * as THREE from 'three';
import { TerrainType, TerrainTypes } from '../config/TerrainConfig.js';
import { BiomeList } from '../config/BiomeConfig.js';
import { BiomeVisuals, TERRAIN_TYPE_KEY } from '../config/BiomeVisuals.js';
import { groundSinkAt } from './GroundSink.js';

// What makes soft ground visible around the troops: a heap of mud or sand
// round every sunk body, and clods or grains kicked up by the ones walking.
// Rebuilt from the soldier list every frame; reads the sim, changes nothing.

const HEAP_CAPACITY = 2500;
const BIT_CAPACITY = 700;
const RANGE = 80;          // from the camera target
const STEP = 0.45;         // metres walked between two kicks
const GRAVITY = 6;

const _dummy = new THREE.Object3D();
const _color = new THREE.Color();
const _hit = { type: -1 };

// A low irregular ring: rises from the hole's edge and fades into the ground.
function heapGeometry() {
  const SEG = 11;
  const rings = [[0.5, -0.35], [0.72, 1.0], [1.0, 0.05]];
  const pos = [];
  const point = (r, k) => {
    const a = (k % SEG) / SEG * Math.PI * 2;
    const lump = 1 + Math.sin(k % SEG * 2.4) * 0.16;
    const [radius, y] = rings[r];
    return [Math.cos(a) * radius * lump, y * (r === 1 ? lump : 1), Math.sin(a) * radius * lump];
  };
  for (let k = 0; k < SEG; k++) {
    for (let r = 0; r < rings.length - 1; r++) {
      const a = point(r, k), b = point(r + 1, k), c = point(r + 1, k + 1), d = point(r, k + 1);
      pos.push(...a, ...c, ...b, ...a, ...d, ...c);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.computeVertexNormals();
  return geo;
}

function instanced(scene, geometry, capacity) {
  const mesh = new THREE.InstancedMesh(
    geometry, new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }), capacity);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.setColorAt(0, _color.setScalar(1));
  mesh.count = 0;
  mesh.frustumCulled = false;
  mesh.receiveShadow = true;
  scene.add(mesh);
  return mesh;
}

// Body footprint relative to a foot soldier's.
function sizeOf(soldier) {
  const def = soldier.unitTypeDef;
  if (def.chargob && soldier.radius > 0.45) return 1.8;
  if (def.mountType === 'hound') return 0.9;
  return def.mountType ? 1.5 : 1;
}

export class GroundFxView {
  constructor(scene) {
    this._heaps = instanced(scene, heapGeometry(), HEAP_CAPACITY);
    this._bits = instanced(scene, new THREE.TetrahedronGeometry(1), BIT_CAPACITY);
    this._particles = [];
    this._walked = new WeakMap();
    this._terrain = null;
    this._colors = new Map();
  }

  // Linear colour of the ground at (x, z), as the terrain surface paints it.
  _groundColor(terrain, type, x, z) {
    const cell = terrain.cellIndexAt(x, z);
    const biome = terrain.biomeGrid && cell >= 0 ? terrain.biomeGrid[cell] : -1;
    const key = type * 64 + biome;
    let color = this._colors.get(key);
    if (!color) {
      let rgb = TerrainTypes[type].color;
      const visual = biome >= 0 ? BiomeVisuals[BiomeList[biome].id] : null;
      const override = visual && visual.ground && visual.ground[TERRAIN_TYPE_KEY[type]];
      if (override) rgb = override.color || (Array.isArray(override) ? override : rgb);
      color = new THREE.Color().setRGB(rgb[0] / 255, rgb[1] / 255, rgb[2] / 255, THREE.SRGBColorSpace);
      this._colors.set(key, color);
    }
    return color;
  }

  _kick(x, y, z, mud, color, size) {
    if (this._particles.length >= BIT_CAPACITY) return;
    const a = Math.random() * Math.PI * 2;
    const out = 0.25 + Math.random() * (mud ? 0.7 : 0.45);
    this._particles.push({
      x: x + Math.cos(a) * 0.15 * size,
      y: y + 0.05,
      z: z + Math.sin(a) * 0.15 * size,
      vx: Math.cos(a) * out,
      vy: mud ? 1.0 + Math.random() * 1.0 : 0.45 + Math.random() * 0.6,
      vz: Math.sin(a) * out,
      floor: y,
      age: 0,
      life: mud ? 0.5 : 0.75,
      size: (mud ? 0.045 : 0.028) * (0.7 + Math.random() * 0.7) * Math.sqrt(size),
      mud,
      color: color
    });
  }

  update(terrain, soldiers, focus, deltaSeconds) {
    if (terrain !== this._terrain) {
      this._terrain = terrain;
      this._colors.clear();
      this._particles.length = 0;
    }
    let heaps = 0;
    if (terrain) {
      for (let i = 0; i < soldiers.length; i++) {
        const s = soldiers[i];
        if (s.state === 'dead' || s.airborneTicksLeft > 0) continue;
        const x = s.pos.x;
        const z = s.pos.z;
        if (Math.abs(x - focus.x) > RANGE || Math.abs(z - focus.z) > RANGE) continue;
        const depth = groundSinkAt(terrain, x, z, _hit);
        if (depth < 0.02) continue;
        const y = terrain.hasElevation ? terrain.heightAt(x, z) : 0;
        const mud = _hit.type === TerrainType.MUD;
        const size = sizeOf(s);
        const color = this._groundColor(terrain, _hit.type, x, z);

        if (heaps < HEAP_CAPACITY) {
          const spread = 0.36 * size;
          _dummy.position.set(x, y + 0.012, z);
          _dummy.rotation.set(0, (i * 2.399) % 6.283, 0);
          _dummy.scale.set(spread, depth * 0.42, spread);
          _dummy.updateMatrix();
          this._heaps.setMatrixAt(heaps, _dummy.matrix);
          this._heaps.setColorAt(heaps, _color.copy(color).multiplyScalar(mud ? 0.8 : 1.08));
          heaps++;
        }

        if (!(deltaSeconds > 0)) continue;
        let w = this._walked.get(s);
        if (!w) {
          this._walked.set(s, { x, z, dist: Math.random() * STEP });
          continue;
        }
        const moved = Math.hypot(x - w.x, z - w.z);
        w.x = x;
        w.z = z;
        if (moved > 2) continue;
        w.dist += moved;
        if (w.dist >= STEP) {
          w.dist -= STEP;
          for (let k = 0; k < 3; k++) this._kick(x, y, z, mud, color, size);
        }
      }
    }
    this._finish(this._heaps, heaps);
    this._updateParticles(deltaSeconds);
  }

  _updateParticles(dt) {
    const list = this._particles;
    let n = 0;
    for (let i = 0; i < list.length; i++) {
      const p = list[i];
      if (dt > 0) {
        p.age += dt;
        if (p.age >= p.life) continue;
        p.vy -= GRAVITY * (p.mud ? 1 : 0.45) * dt;
        p.x += p.vx * dt;
        p.y = Math.max(p.floor, p.y + p.vy * dt);
        p.z += p.vz * dt;
      }
      list[n] = p;
      const fade = 1 - p.age / p.life;
      _dummy.position.set(p.x, p.y, p.z);
      _dummy.rotation.set(p.age * 9, p.age * 7, 0);
      _dummy.scale.setScalar(p.size * (0.35 + fade * 0.65));
      _dummy.updateMatrix();
      this._bits.setMatrixAt(n, _dummy.matrix);
      this._bits.setColorAt(n, _color.copy(p.color).multiplyScalar(p.mud ? 0.75 : 1.35));
      n++;
    }
    list.length = n;
    this._finish(this._bits, n);
  }

  _finish(mesh, count) {
    mesh.count = count;
    mesh.visible = count > 0;
    if (count === 0) return;
    mesh.instanceMatrix.needsUpdate = true;
    mesh.instanceColor.needsUpdate = true;
  }
}
