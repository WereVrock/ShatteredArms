// ===== src/render/TreeLod.js =====
// Per-tree level of detail, on the same tiers and settings as the soldiers
// (LodConfig.js: modelDetail, minModelDetail, lodEnabled, lodDistanceScale).
//
// A bucket of trees is one InstancedMesh (TerrainObstacleView). attach() gives
// it two siblings sharing its material, one per model family:
//   group 0 = tier 0 (close-up)       group 1 = tiers 1-2 (the standard model)
//   group 2 = tiers 3-4 (simplified)
// update() then deals every tree into the group of its own tier by writing its
// matrix and colour into that mesh's buffers (count = how many it holds).
// A bucket wholly inside one group skips the per-tree work.
//
// Trees are bigger than soldiers, so every detail zone is stretched by
// TREE_DISTANCE_SCALE. Distance is on the XZ plane, like the soldiers'.
import * as THREE from 'three';
import { SettingsStore } from '../ui/settings/SettingsStore.js';
import { GraphicsMode } from './GraphicsMode.js';
import { tierForDistance, tierForDistanceWithHysteresis, baseTierOf, EXPERIMENTAL_TIER } from './LodConfig.js';

const TREE_DISTANCE_SCALE = 2;
// Camera must move this far (XZ) before the per-tree tiers are redone.
const MOVE_EPS = 1.5;
// Further than this since the last pass: skip hysteresis and re-pick outright.
const JUMP = 12;

const groupOf = (tier) => (tier === 0 ? 0 : tier >= 3 ? 2 : 1);

export class TreeLod {
  // opts.closeLook: for models that have a close-up look of their own (ruins,
  // camp props), so the Experimental tier (1000) shows it as tier 0.
  constructor(parent, meshList, opts = {}) {
    this._closeLook = !!opts.closeLook;
    this._parent = parent;
    this._meshes = meshList;
    this._entries = [];
    this._cx = NaN;
    this._cz = NaN;
    this._sig = '';
    this._forceFresh = true;
  }

  // base: a finished tier-1 InstancedMesh. geoT0 / geoT3 (either may be null:
  // that group then reuses the standard geometry). rect: [x0, z0, x1, z1].
  attach(base, geoT0, geoT3, rect) {
    const n = base.count;
    if (!n) return;
    base.userData.lodManaged = true;
    const hasColor = !!base.instanceColor;
    const mk = (geo, tag) => {
      const m = new THREE.InstancedMesh(geo || base.geometry, base.material, n);
      if (hasColor) m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3);
      m.castShadow = base.castShadow;
      m.receiveShadow = base.receiveShadow;
      m.name = base.name + tag;
      m.boundingSphere = base.boundingSphere;
      m.count = 0;
      m.visible = false;
      m.userData.lodManaged = true;
      this._parent.add(m);
      this._meshes.push(m);
      return m;
    };
    const m0 = mk(geoT0, '-t0');
    const m2 = mk(geoT3, '-t3');
    const src = base.instanceMatrix.array.slice();
    const srcCol = hasColor ? base.instanceColor.array.slice() : null;
    const x = new Float32Array(n);
    const z = new Float32Array(n);
    for (let i = 0; i < n; i++) { x[i] = src[i * 16 + 12]; z[i] = src[i * 16 + 14]; }
    const c = base.boundingSphere.center;
    this._entries.push({
      meshes: [m0, base, m2], n, src, srcCol, x, z, rect,
      cx: c.x, cz: c.z,
      tier: new Uint8Array(n).fill(1),
      state: ''
    });
  }

  get count() { return this._entries.length; }

  // camPos {x, z}: the camera. cullTarget {x, z} or null: the "hide distant
  // obstacles" centre (a bucket beyond 400 units of it is hidden).
  update(camPos, cullTarget) {
    if (!camPos || !this._entries.length) return;
    const s = SettingsStore.get();
    const sig = `${s.lodEnabled}|${s.modelDetail}|${s.minModelDetail}|${s.lodDistanceScale}`;
    const moved = Math.hypot(camPos.x - this._cx, camPos.z - this._cz);
    const fresh = this._forceFresh || sig !== this._sig || !(moved < JUMP);
    const dirty = fresh || moved >= MOVE_EPS;
    if (dirty) {
      this._cx = camPos.x; this._cz = camPos.z; this._sig = sig; this._forceFresh = false;
    }
    const lodOn = !!s.lodEnabled;
    // Trees have no experimental model: the Experimental tier reads as 1.
    const rawMax = GraphicsMode._detail(s);
    const maxD = this._closeLook && rawMax === EXPERIMENTAL_TIER ? 0 : baseTierOf(rawMax), minD = s.minModelDetail;
    const scale = GraphicsMode._distanceScale(s) * TREE_DISTANCE_SCALE;
    const limitSq = 400 * 400;

    for (const e of this._entries) {
      if (dirty) this._retier(e, camPos, lodOn, maxD, minD, scale, fresh);
      let inRange = true;
      if (cullTarget) {
        const dx = e.cx - cullTarget.x, dz = e.cz - cullTarget.z;
        inRange = dx * dx + dz * dz < limitSq;
      }
      for (const m of e.meshes) {
        const v = inRange && m.count > 0;
        if (m.visible !== v) m.visible = v;
      }
    }
  }

  _retier(e, cam, lodOn, maxD, minD, scale, fresh) {
    const r = e.rect;
    const nx = Math.max(r[0] - cam.x, 0, cam.x - r[2]);
    const nz = Math.max(r[1] - cam.z, 0, cam.z - r[3]);
    const fx = Math.max(Math.abs(r[0] - cam.x), Math.abs(r[2] - cam.x));
    const fz = Math.max(Math.abs(r[1] - cam.z), Math.abs(r[3] - cam.z));
    let gNear, gFar, tNear;
    if (lodOn) {
      tNear = tierForDistance(Math.hypot(nx, nz), maxD, minD, scale);
      gNear = groupOf(tNear);
      gFar = groupOf(tierForDistance(Math.hypot(fx, fz), maxD, minD, scale));
    } else {
      tNear = maxD;
      gNear = gFar = groupOf(maxD);
    }

    if (gNear === gFar) {
      const state = 'u' + gNear;
      if (e.state !== state) {
        const m = e.meshes[gNear];
        m.instanceMatrix.array.set(e.src);
        m.instanceMatrix.needsUpdate = true;
        if (e.srcCol) { m.instanceColor.array.set(e.srcCol); m.instanceColor.needsUpdate = true; }
        for (let g = 0; g < 3; g++) e.meshes[g].count = g === gNear ? e.n : 0;
        e.tier.fill(tNear);
        e.state = state;
      }
      return;
    }

    const counts = [0, 0, 0];
    const { src, srcCol, x, z, tier } = e;
    const mats = e.meshes.map((m) => m.instanceMatrix.array);
    const cols = srcCol ? e.meshes.map((m) => m.instanceColor.array) : null;
    for (let i = 0; i < e.n; i++) {
      const d = Math.hypot(x[i] - cam.x, z[i] - cam.z);
      let t;
      if (!lodOn) t = maxD;
      else if (fresh) t = tierForDistance(d, maxD, minD, scale);
      else {
        t = tier[i];
        for (let k = 0; k < 4; k++) {
          const nt = tierForDistanceWithHysteresis(d, t, maxD, minD, scale);
          if (nt === t) break;
          t = nt;
        }
      }
      tier[i] = t;
      const g = groupOf(t);
      const slot = counts[g]++;
      const a = mats[g], o = slot * 16, q = i * 16;
      for (let k = 0; k < 16; k++) a[o + k] = src[q + k];
      if (cols) {
        const c = cols[g], co = slot * 3, cq = i * 3;
        c[co] = srcCol[cq]; c[co + 1] = srcCol[cq + 1]; c[co + 2] = srcCol[cq + 2];
      }
    }
    for (let g = 0; g < 3; g++) {
      const m = e.meshes[g];
      m.count = counts[g];
      if (counts[g]) {
        m.instanceMatrix.needsUpdate = true;
        if (cols) m.instanceColor.needsUpdate = true;
      }
    }
    e.state = 'mixed';
  }
}
