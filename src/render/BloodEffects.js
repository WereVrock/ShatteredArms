// Gore, render side only: a short red droplet burst on a landed hit, and a
// permanent blood pool under a soldier the instant it dies. Splatter is only
// spawned with gore on; pools are always laid and DeathEffects shows or hides
// them with the setting. Dismemberment is in gore/. This file holds no
// settings lookups.
import * as THREE from 'three';
import { ActiveTerrain } from '../session/ActiveTerrain.js';

// Deterministic PRNG (mulberry32) so the baked textures below are stable
// across reloads (same pattern as GrassField._mulberry32, copied rather
// than imported to keep this file dependency-free).
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Soft round sprite for splatter droplets (replaces PointsMaterial's default
// hard-edged square dot). Built lazily so importing this module never
// touches the DOM.
let _dropletTexture = null;
function dropletTexture() {
  if (_dropletTexture) return _dropletTexture;
  const SIZE = 16;
  const canvas = document.createElement('canvas');
  canvas.width = SIZE;
  canvas.height = SIZE;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createRadialGradient(SIZE / 2, SIZE / 2, 0, SIZE / 2, SIZE / 2, SIZE / 2);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.55, 'rgba(255,255,255,0.9)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, SIZE, SIZE);
  _dropletTexture = new THREE.CanvasTexture(canvas);
  return _dropletTexture;
}

// Irregular soft-edged blob for the ground pool decal: several overlapping
// radial gradients at jittered offsets, so the silhouette reads as a blood
// stain rather than a perfect circle. Built once and reused by every pool
// instance (shape variety between pools comes from per-instance scale/
// rotation in BloodPoolField, not from this texture).
let _bloodBlobTexture = null;
function bloodBlobTexture() {
  if (_bloodBlobTexture) return _bloodBlobTexture;
  const SIZE = 64;
  const canvas = document.createElement('canvas');
  canvas.width = SIZE;
  canvas.height = SIZE;
  const ctx = canvas.getContext('2d');
  const rng = mulberry32(0xB100D);
  const cx = SIZE / 2, cy = SIZE / 2;
  for (let i = 0; i < 6; i++) {
    const angle = rng() * Math.PI * 2;
    const dist = rng() * SIZE * 0.20;
    const x = cx + Math.cos(angle) * dist;
    const y = cy + Math.sin(angle) * dist;
    const r = SIZE * (0.20 + rng() * 0.16);
    const grad = ctx.createRadialGradient(x, y, 0, x, y, r);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(0.65, 'rgba(255,255,255,0.85)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  _bloodBlobTexture = new THREE.CanvasTexture(canvas);
  return _bloodBlobTexture;
}

const SPLATTER_DURATION = 0.5;
const DROPLET_SPEED = 2.4;
const DROPLET_GRAVITY = 9.0;
const DROPLET_COLOR = 0x9c1414;
const DROPLET_COLOR_GREEN = 0x4a7a1e;

// Short-lived spray of blood droplets, arcing away from the strike and
// fading out. One THREE.Points object (a single draw call) per splatter.
// `intense` (GraphicsMode.goreIntense) makes the burst bigger and heavier,
// for the 'normal' gore tier. `greenBlood` (goblins, hobgoblins) swaps the
// droplet colour; everything else about the burst is identical.
export class BloodSplatterView {
  constructor(x, z, dirX, dirZ, scene, intense, greenBlood) {
    this.scene = scene;
    this.timeLeft = SPLATTER_DURATION;

    const count = intense ? 14 : 8;
    const size = intense ? 0.15 : 0.115;
    const positions = new Float32Array(count * 3);
    this.vel = [];
    for (let i = 0; i < count; i++) {
      const spread = (Math.random() - 0.5) * 1.6;
      const speed = DROPLET_SPEED * (0.5 + Math.random() * 0.7) * (intense ? 1.25 : 1);
      this.vel.push({
        x: dirX * speed + spread * 0.6,
        y: 1.0 + Math.random() * 1.2,
        z: dirZ * speed + spread * 0.6
      });
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.PointsMaterial({
      map: dropletTexture(),
      color: greenBlood ? DROPLET_COLOR_GREEN : DROPLET_COLOR,
      size,
      sizeAttenuation: true,
      transparent: true,
      opacity: 1,
      depthWrite: false
    });
    this.points = new THREE.Points(geo, mat);
    this.points.position.set(x, 1.1, z);
    this.points.frustumCulled = false;
    scene.add(this.points);
    this.geo = geo;
    this.mat = mat;
  }

  // Returns false once spent, matching ShieldBreakView's update() contract
  // (BattleRenderer filters its effect list the same way for both).
  update(dt) {
    this.timeLeft -= dt;
    const pos = this.geo.attributes.position.array;
    for (let i = 0; i < this.vel.length; i++) {
      const v = this.vel[i];
      pos[i * 3] += v.x * dt;
      pos[i * 3 + 1] += v.y * dt;
      pos[i * 3 + 2] += v.z * dt;
      v.y -= DROPLET_GRAVITY * dt;
    }
    this.geo.attributes.position.needsUpdate = true;
    this.mat.opacity = Math.max(0, this.timeLeft / SPLATTER_DURATION);
    return this.timeLeft > 0;
  }

  dispose() {
    this.scene.remove(this.points);
    this.geo.dispose();
    this.mat.dispose();
  }
}

const POOL_CAPACITY = 500;      // oldest pool is overwritten beyond this
const POOL_MIN_RADIUS = 0.26;
const POOL_MAX_RADIUS = 0.50;
const POOL_BASE_COLOR = new THREE.Color(0x4c0808);
const POOL_BASE_COLOR_GREEN = new THREE.Color(0x2e4a0a);
const POOL_LIFT = 0.025;        // above the ground
const GRID = 4;                 // quads per side; each corner follows the terrain
const VERTS = (GRID + 1) * (GRID + 1);

// Permanent (until recycled) stain under a corpse, draped over the ground: a
// small grid per pool, every corner at the terrain height under it, so a slope
// never cuts through it. All pools share one geometry (one draw call).
export class BloodPoolField {
  constructor(scene) {
    const position = new Float32Array(POOL_CAPACITY * VERTS * 3);
    const color = new Float32Array(POOL_CAPACITY * VERTS * 3);
    const uv = new Float32Array(POOL_CAPACITY * VERTS * 2);
    const index = new Uint32Array(POOL_CAPACITY * GRID * GRID * 6);
    let o = 0;
    for (let p = 0; p < POOL_CAPACITY; p++) {
      for (let j = 0; j <= GRID; j++) {
        for (let i = 0; i <= GRID; i++) {
          const v = p * VERTS + j * (GRID + 1) + i;
          uv[v * 2] = i / GRID;
          uv[v * 2 + 1] = j / GRID;
          if (i === GRID || j === GRID) continue;
          const below = v + GRID + 1;
          index.set([v, below, v + 1, v + 1, below, below + 1], o);
          o += 6;
        }
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(position, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(color, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setIndex(new THREE.BufferAttribute(index, 1));
    geo.setDrawRange(0, 0);

    const mat = new THREE.MeshBasicMaterial({
      map: bloodBlobTexture(),
      vertexColors: true,
      transparent: true,
      opacity: 0.8,
      depthWrite: false,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2
    });
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1;
    scene.add(this.mesh);
    this._next = 0;
    this._count = 0;
  }

  spawn(x, z, greenBlood) {
    const p = this._next;
    this._next = (this._next + 1) % POOL_CAPACITY;
    this._count = Math.max(this._count, p + 1);

    const base = greenBlood ? POOL_BASE_COLOR_GREEN : POOL_BASE_COLOR;
    const rx = POOL_MIN_RADIUS + Math.random() * (POOL_MAX_RADIUS - POOL_MIN_RADIUS);
    const rz = POOL_MIN_RADIUS + Math.random() * (POOL_MAX_RADIUS - POOL_MIN_RADIUS);
    const yaw = Math.random() * Math.PI * 2;
    const cos = Math.cos(yaw), sin = Math.sin(yaw);
    const shade = 0.75 + Math.random() * 0.5;
    const geo = this.mesh.geometry;
    const position = geo.attributes.position;
    const color = geo.attributes.color;
    for (let j = 0; j <= GRID; j++) {
      for (let i = 0; i <= GRID; i++) {
        const u = (i / GRID * 2 - 1) * rx;
        const w = (j / GRID * 2 - 1) * rz;
        const vx = x + u * cos + w * sin;
        const vz = z - u * sin + w * cos;
        const v = p * VERTS + j * (GRID + 1) + i;
        position.setXYZ(v, vx, ActiveTerrain.heightAt(vx, vz) + POOL_LIFT, vz);
        color.setXYZ(v,
          base.r * shade, base.g * shade, base.b * shade);
      }
    }
    position.needsUpdate = true;
    color.needsUpdate = true;
    geo.setDrawRange(0, this._count * GRID * GRID * 6);
  }

  setVisible(on) {
    this.mesh.visible = on;
  }

  dispose() {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
