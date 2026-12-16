import * as THREE from 'three';
import { hash2 } from '../sim/TerrainNoise.js';
import { GraphicsMode } from './GraphicsMode.js';

// A dragon or a griffon, seen as a tiny dark shape very far away. Rare: one
// crosses the sky every several minutes. Like the horizon dome it rides on the
// camera (always at ~the far plane), so it never gets close or clipped.
// Render only. Models are side-view silhouettes facing +X, in arbitrary units;
// wings are flagged so they can beat in the vertex shader.

const KINDS = {
  dragon: {
    length: 16.5, ang: 0.03, pivot: [1.2, 0.4], beat: 1.5,
    body: [[7.2, 1.0], [6.3, 1.6], [5.7, 1.3], [5.0, 2.1], [4.6, 1.0], [3.2, 0.7], [1.5, 0.6], [-0.5, 0.5],
      [-2.5, 0.2], [-4.5, -0.2], [-6.5, -0.8], [-8.5, -0.9], [-9.4, -0.7],
      [-8.6, -1.4], [-6.5, -1.5], [-4.5, -1.1], [-2.2, -1.0], [-0.5, -1.0], [0.2, -1.6], [1.2, -2.5],
      [2.1, -2.4], [1.8, -1.4], [2.6, -0.9], [3.6, -0.2], [5.0, 0.2], [6.3, 0.4]],
    wing: [[1.2, 0.4], [0.2, 5.2], [-1.6, 9.5], [-3.0, 6.6], [-4.4, 8.4], [-5.6, 4.8], [-6.8, 5.8], [-5.2, 0.3]]
  },
  griffon: {
    length: 15, ang: 0.022, pivot: [0.8, 0.5], beat: 1.9,
    body: [[6.9, 0.7], [6.0, 1.3], [5.3, 1.9], [4.5, 1.6], [4.1, 0.8], [3.0, 0.5], [0, 0.7], [-3, 0.4],
      [-5, 0.1], [-6.5, -0.3], [-8.4, -0.4], [-8.1, -1.5],
      [-6.5, -1.2], [-4, -0.9], [-1, -1.0], [0.3, -1.6], [1.0, -2.7], [1.9, -2.6], [1.8, -1.5], [3.0, -0.9],
      [4.2, -0.2], [5.2, 0.4], [5.8, 0.5]],
    wing: [[0.8, 0.5], [0.3, 4.0], [-1.0, 7.2], [-2.6, 8.4], [-4.2, 7.8], [-5.8, 6.2], [-5.2, 5.0], [-6.4, 3.6],
      [-5.2, 2.0], [-3.8, 0.4]]
  }
};

function silhouette(kind) {
  const pos = [], idx = [], wing = [];
  const add = (poly, isWing) => {
    const pts = poly.map(p => new THREE.Vector2(p[0], p[1]));
    const tris = THREE.ShapeUtils.triangulateShape(pts, []);
    const base = pos.length / 3;
    for (const p of pts) { pos.push(p.x, p.y, 0); wing.push(isWing ? 1 : 0); }
    for (const t of tris) idx.push(base + t[0], base + t[1], base + t[2]);
  };
  add(kind.body, false);
  add(kind.wing, true);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aWing', new THREE.Float32BufferAttribute(wing, 1));
  g.setIndex(idx);
  return g;
}

export class FarCreatures {
  constructor(scene, terrain) {
    this.scene = scene;
    const s = Number(terrain && terrain.seed);
    this.seed = Number.isFinite(s) ? Math.floor(s) | 0 : 1;
    this.n = 0;
    this.material = new THREE.ShaderMaterial({
      side: THREE.DoubleSide,
      transparent: true,
      depthWrite: false,
      fog: false,
      uniforms: {
        time: { value: 0 }, beat: { value: 1.6 }, pivot: { value: new THREE.Vector2() },
        tint: { value: new THREE.Color(0x15171c) }
      },
      vertexShader: `
        uniform float time, beat;
        uniform vec2 pivot;
        attribute float aWing;
        void main() {
          vec3 p = position;
          // Seen from the side, a wing beat reads as the wing sweeping up and down.
          float s = sin(time * beat) * 0.75 + 0.25;
          p.y = mix(p.y, pivot.y + (p.y - pivot.y) * s, aWing);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
        }`,
      fragmentShader: `
        uniform vec3 tint;
        void main() {
          gl_FragColor = vec4(tint, 0.82);
          #include <colorspace_fragment>
        }`
    });
    this.meshes = {};
    for (const [name, def] of Object.entries(KINDS)) {
      const m = new THREE.Mesh(silhouette(def), this.material.clone());
      m.material.uniforms.beat.value = def.beat;
      m.material.uniforms.pivot.value.set(def.pivot[0], def.pivot[1]);
      m.frustumCulled = false;
      m.visible = false;
      m.renderOrder = -40;
      m.matrixAutoUpdate = false;
      scene.add(m);
      this.meshes[name] = m;
    }
    this.active = null;
    this._clock = 0;
    this._next = 60 + this._rnd() * 120; // the first one, a minute or three in
    this._sky = new THREE.Color();
    this._basis = new THREE.Matrix4();
    this._v = { n: new THREE.Vector3(), r: new THREE.Vector3(), u: new THREE.Vector3() };
  }

  _rnd() { return hash2(this.seed, this.n++, 9091); }

  // Starts one now (the timer calls it; tests may too).
  spawn(name) {
    const kind = name || (this._rnd() < 0.5 ? 'dragon' : 'griffon');
    const dir = this._rnd() < 0.5 ? -1 : 1;
    const span = 2.0 + this._rnd() * 0.6;              // radians of sky it crosses
    const speed = 0.0045 + this._rnd() * 0.002;        // radians per second
    this.active = {
      kind, dir, span, speed, t: 0,
      az0: this._rnd() * Math.PI * 2,
      el: 0.17 + this._rnd() * 0.12,                    // above the ridge line
      phase: this._rnd() * 6.283
    };
  }

  update(dt, now, camera, fogColor) {
    const hide = GraphicsMode.disableAnimations;
    for (const m of Object.values(this.meshes)) m.visible = false;
    if (hide) return;
    if (!this.active) {
      this._clock += dt;
      if (this._clock >= this._next) {
        this._clock = 0;
        this._next = 360 + this._rnd() * 540; // then one every 6-15 minutes
        this.spawn();
      }
      return;
    }
    const a = this.active;
    a.t += dt;
    const done = a.t * a.speed;
    if (done > a.span) { this.active = null; return; }
    const def = KINDS[a.kind];
    const m = this.meshes[a.kind];
    // Fades in and out over the first and last stretch of its path.
    const edge = Math.min(done, a.span - done);
    const fade = Math.min(1, edge / 0.25);
    const az = a.az0 + a.dir * done;
    const el = a.el + Math.sin(a.t * 0.05 + a.phase) * 0.012;
    const D = camera.far * 0.85;
    const v = this._v;
    v.n.set(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el));
    // Screen plane: r runs along the horizon in its travel direction, u is up on that plane.
    v.r.set(Math.cos(az) * a.dir, 0, -Math.sin(az) * a.dir);
    v.u.crossVectors(v.n, v.r);
    const size = (D * def.ang) / def.length;
    const e = this._basis.elements;
    e[0] = v.r.x * size; e[1] = v.r.y * size; e[2] = v.r.z * size; e[3] = 0;
    e[4] = v.u.x * size; e[5] = v.u.y * size; e[6] = v.u.z * size; e[7] = 0;
    e[8] = v.n.x; e[9] = v.n.y; e[10] = v.n.z; e[11] = 0;
    e[12] = camera.position.x + v.n.x * D;
    e[13] = camera.position.y + v.n.y * D;
    e[14] = camera.position.z + v.n.z * D;
    e[15] = 1;
    m.matrix.copy(this._basis);
    m.matrixWorldNeedsUpdate = true;
    m.visible = true;
    const u = m.material.uniforms;
    u.time.value = now + a.phase;
    u.tint.value.set(0x15171c);
    if (fogColor) {
      // Far away: mostly the haze-lit sky colour, only a little darker than it.
      const sky = this._sky.setRGB(
        Math.min(1, fogColor.r * 1.45 + 0.035), Math.min(1, fogColor.g * 1.45 + 0.035), Math.min(1, fogColor.b * 1.45 + 0.035));
      u.tint.value.lerp(sky, 0.78 + (1 - fade) * 0.22);
    }
  }

  dispose() {
    for (const m of Object.values(this.meshes)) {
      this.scene.remove(m);
      m.geometry.dispose();
      m.material.dispose();
    }
    this.material.dispose();
  }
}
