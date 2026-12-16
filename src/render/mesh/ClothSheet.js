// ===== src/render/mesh/ClothSheet.js =====
// Smooth waving cloth for banners, officer capes and lance pennons.
//
// A sheet is a parametric grid: rest(u, v) gives each grid point's resting
// position, wave(u, v, t) its displacement along a per-point flap direction.
// Grid lines are given as explicit u / v lists, so a colour border can sit
// exactly on a grid line and stay crisp (each quad has its own 4 vertices and
// one flat colour) while the normals are computed on the shared grid, so the
// shading is smooth across quads — no visible segments.
//
// One geometry is SHARED by every soldier that uses the same key (shape,
// team, phase slot). All registered sheets are updated together, once per
// animation frame, by this module's own requestAnimationFrame loop — so the
// per-soldier views and the SoldierInstancer need no per-frame work: an
// instanced bucket draws the shared geometry, whose vertices just changed.
//
// Static mode (GraphicsMode.staticCloth or disableAnimations): every sheet is
// frozen once at its own fixed moment of the wave and never touched again
// until flapping is switched back on.
import * as THREE from 'three';
import { GraphicsMode } from '../GraphicsMode.js';
import { stepGoblinCloth } from './GoblinClothSway.js';

const _sheets = new Map();          // key -> Sheet
let _loopRunning = false;
let _frozen = null;                 // last static state the sheets were written in

// The moment a static sheet is frozen at, per slot offset (seconds).
const STATIC_TIME = 0.35;

export function clothIsStatic() {
  return GraphicsMode.staticCloth || GraphicsMode.disableAnimations;
}

class Sheet {
  // spec: { us, vs, rest(u,v)->[x,y,z], flapDir(u,v)->[x,y,z], wave(u,v,t)->number,
  //         color(u,v)->hex (quad centre), phase, uv?(u,v)->[s,t] for a
  //         textured material }
  constructor(spec) {
    this.spec = spec;
    const nu = spec.us.length, nv = spec.vs.length;
    this.nu = nu; this.nv = nv;
    const n = nu * nv;
    this.rest = new Float32Array(n * 3);
    this.dir = new Float32Array(n * 3);
    this.grid = new Float32Array(n * 3);
    this.gridN = new Float32Array(n * 3);
    for (let j = 0; j < nv; j++) {
      for (let i = 0; i < nu; i++) {
        const k = (j * nu + i) * 3;
        const r = spec.rest(spec.us[i], spec.vs[j]);
        const d = spec.flapDir(spec.us[i], spec.vs[j]);
        this.rest[k] = r[0]; this.rest[k + 1] = r[1]; this.rest[k + 2] = r[2];
        this.dir[k] = d[0]; this.dir[k + 1] = d[1]; this.dir[k + 2] = d[2];
      }
    }

    // Per-quad vertices (crisp colours), indexed two triangles per quad.
    const quads = (nu - 1) * (nv - 1);
    const pos = new Float32Array(quads * 4 * 3);
    const nor = new Float32Array(quads * 4 * 3);
    const col = new Float32Array(quads * 4 * 3);
    const uvs = spec.uv ? new Float32Array(quads * 4 * 2) : null;
    const idx = [];
    this.corner = new Uint32Array(quads * 4);   // vertex -> grid point
    const c = new THREE.Color();
    let q = 0;
    for (let j = 0; j < nv - 1; j++) {
      for (let i = 0; i < nu - 1; i++) {
        const g = [j * nu + i, j * nu + i + 1, (j + 1) * nu + i, (j + 1) * nu + i + 1];
        c.setHex(spec.color((spec.us[i] + spec.us[i + 1]) / 2, (spec.vs[j] + spec.vs[j + 1]) / 2));
        for (let m = 0; m < 4; m++) {
          const vtx = q * 4 + m;
          this.corner[vtx] = g[m];
          col[vtx * 3] = c.r; col[vtx * 3 + 1] = c.g; col[vtx * 3 + 2] = c.b;
          if (uvs) {
            const gi = g[m] % nu, gj = (g[m] - gi) / nu;
            const st = spec.uv(spec.us[gi], spec.vs[gj]);
            uvs[vtx * 2] = st[0]; uvs[vtx * 2 + 1] = st[1];
          }
        }
        const b = q * 4;
        idx.push(b, b + 2, b + 1, b + 1, b + 2, b + 3);
        q++;
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    if (uvs) geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geo.setIndex(idx);
    this.geometry = geo;
    this.frame(STATIC_TIME + spec.phase);
    geo.computeBoundingSphere();
    geo.boundingSphere.radius *= 1.5;   // room for the flapping
  }

  frame(t) {
    const { nu, nv, rest, dir, grid, gridN, spec } = this;
    for (let j = 0; j < nv; j++) {
      for (let i = 0; i < nu; i++) {
        const k = (j * nu + i) * 3;
        const w = spec.wave(spec.us[i], spec.vs[j], t);
        grid[k] = rest[k] + dir[k] * w;
        grid[k + 1] = rest[k + 1] + dir[k + 1] * w;
        grid[k + 2] = rest[k + 2] + dir[k + 2] * w;
      }
    }
    // Smooth normals from the grid's own neighbours (central differences).
    for (let j = 0; j < nv; j++) {
      const j0 = Math.max(0, j - 1), j1 = Math.min(nv - 1, j + 1);
      for (let i = 0; i < nu; i++) {
        const i0 = Math.max(0, i - 1), i1 = Math.min(nu - 1, i + 1);
        const a = (j * nu + i1) * 3, b = (j * nu + i0) * 3;
        const cc = (j1 * nu + i) * 3, d = (j0 * nu + i) * 3;
        const ux = grid[a] - grid[b], uy = grid[a + 1] - grid[b + 1], uz = grid[a + 2] - grid[b + 2];
        const vx = grid[cc] - grid[d], vy = grid[cc + 1] - grid[d + 1], vz = grid[cc + 2] - grid[d + 2];
        let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
        let len = Math.hypot(nx, ny, nz);
        const k = (j * nu + i) * 3;
        if (len < 1e-9) {   // degenerate point (pennant tip): reuse a neighbour's
          const p = (j * nu + (i > 0 ? i - 1 : i)) * 3;
          nx = gridN[p]; ny = gridN[p + 1]; nz = gridN[p + 2]; len = Math.hypot(nx, ny, nz) || 1;
        }
        gridN[k] = nx / len; gridN[k + 1] = ny / len; gridN[k + 2] = nz / len;
      }
    }
    const pos = this.geometry.attributes.position;
    const nor = this.geometry.attributes.normal;
    const pa = pos.array, na = nor.array, corner = this.corner;
    for (let v = 0; v < corner.length; v++) {
      const k = corner[v] * 3, o = v * 3;
      pa[o] = grid[k]; pa[o + 1] = grid[k + 1]; pa[o + 2] = grid[k + 2];
      na[o] = gridN[k]; na[o + 1] = gridN[k + 1]; na[o + 2] = gridN[k + 2];
    }
    pos.needsUpdate = true;
    nor.needsUpdate = true;
  }
}

// Returns the shared geometry for `key`, building it from `makeSpec()` once.
export function clothGeometry(key, makeSpec) {
  let sheet = _sheets.get(key);
  if (!sheet) {
    sheet = new Sheet(makeSpec());
    _sheets.set(key, sheet);
    startLoop();
  }
  return sheet.geometry;
}

// Evenly spaced parameter list from a to b with `n` steps, plus any extra
// break values (border lines) merged in and sorted.
export function steps(a, b, n, extra = []) {
  const out = [];
  for (let i = 0; i <= n; i++) out.push(a + (b - a) * i / n);
  for (const e of extra) if (!out.some(x => Math.abs(x - e) < 1e-6)) out.push(e);
  return out.sort((x, y) => x - y);
}

// Shared vertex-colour cloth material.
let _material = null;
export function clothMaterial() {
  if (!_material) _material = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  return _material;
}

// Writes every sheet for time `seconds` (or its frozen pose in static mode).
// The frame loop calls it; tools and previews can call it directly (e.g. a
// hidden page, where requestAnimationFrame never fires).
export function stepCloth(seconds) {
  stepGoblinCloth(seconds);
  if (clothIsStatic()) {
    if (_frozen !== true) {
      for (const s of _sheets.values()) s.frame(STATIC_TIME + s.spec.phase);
      _frozen = true;
    }
    return;
  }
  for (const s of _sheets.values()) s.frame(seconds + s.spec.phase);
  _frozen = false;
}

function tick(nowMs) {
  if (_sheets.size === 0) { _loopRunning = false; return; }
  stepCloth(nowMs / 1000);
  requestAnimationFrame(tick);
}

function startLoop() {
  if (_loopRunning || typeof requestAnimationFrame !== 'function') return;
  _loopRunning = true;
  requestAnimationFrame(tick);
}
