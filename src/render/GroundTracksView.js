import * as THREE from 'three';
import { BiomeList } from '../config/BiomeConfig.js';
import { BiomeVisuals } from '../config/BiomeVisuals.js';
import { TerrainType } from '../config/TerrainConfig.js';
import { isDown } from './GetUpMotion.js';
import { createGroundTrackAtlas, TRACK_ATLAS_COLUMNS, TrackShape } from './GroundTrackAtlas.js';

const CAPACITY = 4096;
const RANGE = 38;
const LIFT = 0.022;
const TRACK_LIFE_SECONDS = 30;
const VERTICES_PER_TRACK = 9;
const TRIANGLES = [0, 3, 1, 1, 3, 4, 1, 4, 2, 2, 4, 5, 3, 6, 4, 4, 6, 7, 4, 7, 5, 5, 7, 8];
const soil = (color, opacity) => ({ color: new THREE.Color(color), opacity });
const SOIL = {
  [TerrainType.MUD]: soil(0x24160f, 0.68),
  [TerrainType.SAND]: soil(0x695233, 0.34),
  [TerrainType.ROAD]: soil(0x493921, 0.24),
  [TerrainType.FOREST_FLOOR]: soil(0x222012, 0.27),
  [TerrainType.GRASS]: soil(0x273619, 0.18)
};
const SNOW = soil(0x667784, 0.34);

const FOOT = { shape: TrackShape.BOOT, stride: 0.47, spread: 0.135, width: 0.21, length: 0.35 };
const TRACKS = {
  horse: { shape: TrackShape.HOOF, stride: 0.70, spread: 0.27, width: 0.23, length: 0.25 },
  hound: { shape: TrackShape.PAW, stride: 0.45, spread: 0.20, width: 0.20, length: 0.22 },
  chargob: { shape: TrackShape.CLOVEN, stride: 0.85, spread: 0.34, width: 0.32, length: 0.34 },
  beast: { shape: TrackShape.CLOVEN, stride: 0.90, spread: 0.39, width: 0.33, length: 0.35 }
};

function trackSoil(terrain, type, cell) {
  const biome = BiomeList[terrain.biomeGrid?.[cell]];
  const snowHeight = BiomeVisuals[biome?.id]?.snowHeight;
  if ((SOIL[type] || type === TerrainType.ROCKY) && snowHeight !== undefined) {
    const x = terrain.cellCenterX(cell % terrain.cols);
    const z = terrain.cellCenterZ(Math.floor(cell / terrain.cols));
    if (terrain.heightAt(x, z) > snowHeight + 1) return SNOW;
  }
  return SOIL[type];
}

function createBatch(time) {
  const geometry = new THREE.BufferGeometry();
  for (const [name, size] of [['position', 3], ['uv', 2], ['color', 3], ['trackAge', 3]]) {
    const attribute = new THREE.BufferAttribute(new Float32Array(CAPACITY * VERTICES_PER_TRACK * size), size);
    geometry.setAttribute(name, attribute.setUsage(THREE.DynamicDrawUsage));
  }
  const normals = new Float32Array(CAPACITY * VERTICES_PER_TRACK * 3);
  for (let i = 1; i < normals.length; i += 3) normals[i] = 1;
  geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  const indices = new Uint16Array(CAPACITY * TRIANGLES.length);
  for (let slot = 0; slot < CAPACITY; slot++) {
    for (let i = 0; i < TRIANGLES.length; i++) {
      indices[slot * TRIANGLES.length + i] = slot * VERTICES_PER_TRACK + TRIANGLES[i];
    }
  }
  geometry.setIndex(new THREE.BufferAttribute(indices, 1));
  geometry.setDrawRange(0, 0);

  const material = new THREE.MeshLambertMaterial({
    map: createGroundTrackAtlas(), vertexColors: true, transparent: true,
    depthWrite: false, alphaTest: 0.012,
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1
  });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.trackTime = time;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float trackTime;\nattribute vec3 trackAge;\nvarying float trackAlpha;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n' +
        'trackAlpha = trackAge.z * (1.0 - smoothstep(trackAge.y * 0.45, trackAge.y, trackTime - trackAge.x));');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float trackAlpha;')
      .replace('#include <alphatest_fragment>', 'diffuseColor.a *= trackAlpha;\n#include <alphatest_fragment>');
  };

  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'Ground tracks';
  mesh.frustumCulled = false;
  mesh.receiveShadow = true;
  mesh.visible = false;
  return mesh;
}

export class GroundTracksView {
  constructor(scene) {
    this._scene = scene;
    this._mesh = null;
    this._terrain = null;
    this._walkers = new WeakMap();
    this._time = { value: 0 };
    this._lastExpiry = 0;
    this._cursor = 0;
    this._count = 0;
    this._written = 0;
  }

  update(terrain, soldiers, focus, dt, enabled) {
    const activeTerrain = enabled ? terrain : null;
    if (activeTerrain !== this._terrain) {
      this._terrain = activeTerrain;
      this._walkers = new WeakMap();
      this._time.value = this._lastExpiry = this._cursor = this._count = 0;
      if (this._mesh) this._mesh.visible = false;
    }
    if (!activeTerrain || !(dt > 0)) return;

    this._time.value += dt;
    const start = this._cursor;
    this._written = 0;
    for (const soldier of soldiers) {
      const { x, z } = soldier.pos;
      if (soldier.state === 'dead' || soldier.state === 'extracted' || soldier.airborneTicksLeft > 0 ||
          isDown(soldier) || Math.abs(x - focus.x) > RANGE || Math.abs(z - focus.z) > RANGE) {
        this._walkers.delete(soldier);
        continue;
      }
      this._sample(soldier, x, z);
    }

    if (!this._mesh) return;
    this._mesh.visible = this._time.value < this._lastExpiry;
    if (this._written === 0) return;
    const geometry = this._mesh.geometry;
    geometry.setDrawRange(0, this._count * TRIANGLES.length);
    for (const attribute of Object.values(geometry.attributes)) {
      if (attribute.usage !== THREE.DynamicDrawUsage) continue;
      const slotSize = VERTICES_PER_TRACK * attribute.itemSize;
      // The ring writes one contiguous span, or two when it wraps.
      // If rendering skipped the last update, upload the combined changes in full.
      if (attribute.updateRanges.length) {
        attribute.clearUpdateRanges();
        attribute.addUpdateRange(0, attribute.array.length);
        attribute.needsUpdate = true;
        continue;
      }
      const count = Math.min(this._written, CAPACITY);
      const tail = Math.min(count, CAPACITY - start);
      attribute.addUpdateRange(start * slotSize, tail * slotSize);
      if (count > tail) attribute.addUpdateRange(0, (count - tail) * slotSize);
      attribute.needsUpdate = true;
    }
  }

  _sample(soldier, x, z) {
    const previous = this._walkers.get(soldier);
    if (!previous) {
      this._walkers.set(soldier, { x, z, distance: 0, side: 1 });
      return;
    }
    const dx = x - previous.x;
    const dz = z - previous.z;
    const distance = Math.hypot(dx, dz);
    previous.x = x;
    previous.z = z;
    if (distance === 0) return;
    // Skip snaps and network corrections rather than painting a trail across them.
    if (distance > 2.5) {
      previous.distance = 0;
      return;
    }
    const profile = TRACKS[soldier.unitTypeDef.mountType] || FOOT;
    const size = profile === FOOT ? THREE.MathUtils.clamp((soldier.radius || 0.3) / 0.3, 0.7, 1.8) : 1;
    const stride = profile.stride * size;
    let step = stride - previous.distance;
    const fx = dx / distance;
    const fz = dz / distance;
    for (; step <= distance; step += stride) {
      const offset = previous.side * profile.spread * size;
      this._stamp(x + (step - distance) * fx + offset * fz,
        z + (step - distance) * fz - offset * fx, fx, fz, profile, size, previous.side);
      previous.side *= -1;
    }
    previous.distance = distance - step + stride;
  }

  _stamp(x, z, fx, fz, profile, size, side) {
    const terrain = this._terrain;
    const cell = terrain.cellIndexAt(x, z);
    if (cell < 0) return;
    const type = terrain.typeAt(x, z);
    const surface = trackSoil(terrain, type, cell);
    if (!surface) return;

    const halfWidth = profile.width * size * 0.5;
    const halfLength = profile.length * size * 0.5;
    for (let corner = 0; corner < 4; corner++) {
      const lateral = (corner & 1 ? halfWidth : -halfWidth);
      const forward = (corner & 2 ? halfLength : -halfLength);
      const px = x + lateral * fz + forward * fx;
      const pz = z - lateral * fx + forward * fz;
      if (terrain.cellIndexAt(px, pz) < 0 || terrain.typeAt(px, pz) !== type) return;
    }

    if (!this._mesh) {
      this._mesh = createBatch(this._time);
      this._scene.add(this._mesh);
    }
    const { position, uv, color, trackAge } = this._mesh.geometry.attributes;
    for (let row = 0; row < 3; row++) {
      const forward = (row - 1) * halfLength;
      for (let col = 0; col < 3; col++) {
        const lateral = (col - 1) * halfWidth;
        const px = x + lateral * fz + forward * fx;
        const pz = z - lateral * fx + forward * fz;
        const vertex = this._cursor * VERTICES_PER_TRACK + row * 3 + col;
        position.setXYZ(vertex, px, terrain.heightAt(px, pz) + LIFT, pz);
        const u = side > 0 ? col * 0.5 : 1 - col * 0.5;
        uv.setXY(vertex, (profile.shape + u) / TRACK_ATLAS_COLUMNS, row * 0.5);
        color.setXYZ(vertex, surface.color.r, surface.color.g, surface.color.b);
        trackAge.setXYZ(vertex, this._time.value, TRACK_LIFE_SECONDS, surface.opacity);
      }
    }
    this._lastExpiry = this._time.value + TRACK_LIFE_SECONDS;
    this._cursor = (this._cursor + 1) % CAPACITY;
    this._count = Math.min(this._count + 1, CAPACITY);
    this._written++;
  }
}
