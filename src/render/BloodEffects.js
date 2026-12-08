// Gore, render side only: a short red droplet burst on a landed hit, and a
// permanent blood-pool decal under a soldier the instant it dies. Both are
// gated by GraphicsMode.showGore at the call site (BattleRenderer /
// DeathEffects) so this file itself holds no settings lookups.
import * as THREE from 'three';

const SPLATTER_DURATION = 0.45;
const DROPLET_COUNT = 7;
const DROPLET_SPEED = 2.4;
const DROPLET_GRAVITY = 9.0;
const DROPLET_SIZE = 0.09;
const DROPLET_COLOR = 0x8c0f0f;

// Short-lived spray of blood droplets, arcing away from the strike and
// fading out. One THREE.Points object (a single draw call) per splatter.
export class BloodSplatterView {
  constructor(x, z, dirX, dirZ, scene) {
    this.scene = scene;
    this.timeLeft = SPLATTER_DURATION;

    const positions = new Float32Array(DROPLET_COUNT * 3);
    this.vel = [];
    for (let i = 0; i < DROPLET_COUNT; i++) {
      const spread = (Math.random() - 0.5) * 1.6;
      const speed = DROPLET_SPEED * (0.5 + Math.random() * 0.7);
      this.vel.push({
        x: dirX * speed + spread * 0.6,
        y: 1.0 + Math.random() * 1.2,
        z: dirZ * speed + spread * 0.6
      });
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.PointsMaterial({
      color: DROPLET_COLOR,
      size: DROPLET_SIZE,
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
const POOL_MIN_RADIUS = 0.35;
const POOL_MAX_RADIUS = 0.65;
const POOL_COLOR = 0x3a0808;

// Permanent (until recycled) flat decal dropped under a corpse. Every pool
// across the whole battle lives in one InstancedMesh — the same pattern as
// BattleRenderer's selection-ring pool — so the gore never costs more than
// one extra draw call.
export class BloodPoolInstancer {
  constructor(scene) {
    const geo = new THREE.CircleGeometry(1, 10);
    geo.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({
      color: POOL_COLOR,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1
    });
    this.mesh = new THREE.InstancedMesh(geo, mat, POOL_CAPACITY);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1;
    scene.add(this.mesh);
    this._next = 0;
    this._dummy = new THREE.Object3D();
  }

  spawn(x, groundY, z) {
    const i = this._next;
    this._next = (this._next + 1) % POOL_CAPACITY;
    this.mesh.count = Math.max(this.mesh.count, i + 1);

    const r = POOL_MIN_RADIUS + Math.random() * (POOL_MAX_RADIUS - POOL_MIN_RADIUS);
    this._dummy.position.set(x, groundY + 0.015, z);
    this._dummy.rotation.set(0, Math.random() * Math.PI * 2, 0);
    this._dummy.scale.setScalar(r);
    this._dummy.updateMatrix();
    this.mesh.setMatrixAt(i, this._dummy.matrix);
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
