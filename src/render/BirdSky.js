import * as THREE from 'three';
import { hash2 } from '../sim/TerrainNoise.js';
import { GraphicsMode } from './GraphicsMode.js';

// Flocks of birds crossing the sky now and then. Render only: nothing here
// touches the simulation. One InstancedMesh, wings flap in the vertex shader.

const MAX_BIRDS = 48;
const SPAWN_RADIUS = 650;   // flocks enter and leave this far from the map centre
const SIZE = 2.6;           // model is ~2.4 wide; this makes a wingspan of ~3.6
const WING = 1.2;

function birdGeometry() {
  // Forward is +Z, wings along X. aTip: 0 at the body, 1 at the wing tips.
  const v = [
    0, 0, 0.45, -0.1, 0, -0.3, 0.1, 0, -0.3,           // body
    -0.05, 0, 0.2, -WING, 0, -0.05, -0.05, 0, -0.2,    // left wing
    0.05, 0, 0.2, WING, 0, -0.05, 0.05, 0, -0.2        // right wing
  ];
  const tip = [0, 0, 0, 0, 1, 0, 0, 1, 0];
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
  g.setAttribute('aTip', new THREE.Float32BufferAttribute(tip, 1));
  return g;
}

export class BirdSky {
  constructor(scene, terrain) {
    this.scene = scene;
    let s = Number(terrain && terrain.seed);
    this.seed = Number.isFinite(s) ? Math.floor(s) | 0 : 1;
    this.n = 0; // rolls used so far
    const geo = birdGeometry();
    this._phase = new THREE.InstancedBufferAttribute(new Float32Array(MAX_BIRDS), 1);
    geo.setAttribute('aPhase', this._phase);
    this.material = new THREE.ShaderMaterial({
      side: THREE.DoubleSide,
      depthWrite: false,
      fog: false,
      transparent: true,
      uniforms: { time: { value: 0 }, tint: { value: new THREE.Color(0x14161a) } },
      vertexShader: `
        uniform float time;
        attribute float aTip;
        attribute float aPhase;
        void main() {
          vec3 p = position;
          // Down-stroke is quicker than the up-stroke; tips lag the roots.
          float f = sin(time * 7.0 + aPhase) * 0.8 + sin(time * 14.0 + aPhase) * 0.15;
          p.y += f * aTip * 0.55;
          p.z += abs(f) * aTip * 0.12;
          gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(p, 1.0);
        }`,
      fragmentShader: `
        uniform vec3 tint;
        void main() {
          gl_FragColor = vec4(tint, 0.9);
          #include <colorspace_fragment>
        }`
    });
    this.mesh = new THREE.InstancedMesh(geo, this.material, MAX_BIRDS);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = -50;
    this.mesh.count = 0;
    scene.add(this.mesh);

    this.flocks = [];
    this._center = { x: 0, z: 0 };
    const r = terrain && (terrain.region || terrain.bounds);
    if (r) this._center = { x: (r.minX + r.maxX) / 2, z: (r.minZ + r.maxZ) / 2 };
    this._last = 0;
    this._clock = 0;
    this._nextFlock = 4 + this._rnd() * 10; // first flock soon
    this._m = new THREE.Matrix4();
    this._q = new THREE.Quaternion();
    this._pos = new THREE.Vector3();
    this._scl = new THREE.Vector3(SIZE, SIZE, SIZE);
    this._up = new THREE.Vector3(0, 1, 0);
  }

  _rnd() { return hash2(this.seed, this.n++, 777); }

  _spawn() {
    const used = this.flocks.reduce((a, f) => a + f.birds.length, 0);
    const size = 3 + Math.floor(this._rnd() * 7); // 3..9
    if (used + size > MAX_BIRDS) return;
    const ang = this._rnd() * Math.PI * 2;
    const off = (this._rnd() - 0.5) * 300; // path misses the centre by up to 150
    const dir = { x: -Math.cos(ang), z: -Math.sin(ang) };
    const side = { x: -dir.z, z: dir.x };
    const c = this._center;
    const start = {
      x: c.x + Math.cos(ang) * SPAWN_RADIUS + side.x * off,
      z: c.z + Math.sin(ang) * SPAWN_RADIUS + side.z * off
    };
    const speed = 9 + this._rnd() * 7;
    const alt = 35 + this._rnd() * 40;
    const birds = [];
    for (let i = 0; i < size; i++) {
      // Loose V: the leader first, the rest trailing out to both sides.
      const rank = Math.ceil(i / 2), left = i % 2 ? 1 : -1;
      birds.push({
        back: i ? rank * (3 + this._rnd() * 2) : 0,
        side: i ? left * rank * (3.5 + this._rnd() * 2) : 0,
        dy: (this._rnd() - 0.5) * 4,
        bob: this._rnd() * 6.283,
        flap: this._rnd() * 6.283
      });
    }
    this.flocks.push({
      start, dir, side, speed, alt, birds, t: 0,
      life: (SPAWN_RADIUS * 2 + 80) / speed
    });
  }

  update(dt, now, fogColor) {
    const hide = GraphicsMode.disableAnimations;
    this.mesh.visible = !hide;
    if (hide) return;
    this.material.uniforms.time.value = now;
    if (fogColor) this.material.uniforms.tint.value.set(0x14161a).lerp(fogColor, 0.2);
    this._clock += dt;
    if (this._clock >= this._nextFlock) {
      this._clock = 0;
      this._nextFlock = 25 + this._rnd() * 50; // a flock every half minute or so
      this._spawn();
    }
    let i = 0;
    for (const f of this.flocks) f.t += dt;
    this.flocks = this.flocks.filter(f => f.t < f.life);
    for (const f of this.flocks) {
      const d = f.t * f.speed;
      const yaw = Math.atan2(f.dir.x, f.dir.z);
      this._q.setFromAxisAngle(this._up, yaw);
      for (const b of f.birds) {
        const along = d - b.back;
        this._pos.set(
          f.start.x + f.dir.x * along + f.side.x * b.side,
          f.alt + b.dy + Math.sin(now * 0.7 + b.bob) * 0.8,
          f.start.z + f.dir.z * along + f.side.z * b.side
        );
        this._m.compose(this._pos, this._q, this._scl);
        this._phase.array[i] = b.flap;
        this.mesh.setMatrixAt(i++, this._m);
      }
    }
    this.mesh.count = i;
    this.mesh.instanceMatrix.needsUpdate = true;
    this._phase.needsUpdate = true;
  }

  dispose() {
    this.scene.remove(this.mesh);
    this.mesh.geometry.dispose();
    this.material.dispose();
  }
}
