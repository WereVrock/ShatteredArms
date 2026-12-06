import * as THREE from 'three';
import { createLavaMaterial } from './LavaShader.js';
import { hash2 } from '../sim/TerrainNoise.js';

// What the volcano's cone (shaped in the terrain heights) does not give: the
// lava in the crater, its glow and the smoke column. Animated from the wall
// clock.

const SMOKE_PUFFS = 26;
const SMOKE_RISE = 62;

function puffTexture() {
  const N = 64;
  const data = new Uint8Array(N * N * 4).fill(255);
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const d = Math.hypot(x + 0.5 - N / 2, y + 0.5 - N / 2) / (N / 2);
      const s = Math.max(0, 1 - d);
      data[(y * N + x) * 4 + 3] = s * s * (3 - 2 * s) * 255;
    }
  }
  const tex = new THREE.DataTexture(data, N, N, THREE.RGBAFormat);
  tex.magFilter = tex.minFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

export class VolcanoView {
  constructor(parent, terrain) {
    this._parent = parent;
    this._objects = [];
    this._disposables = [];
    const v = terrain.volcano;
    if (v.craterY === undefined) return;

    const puff = puffTexture();
    this._disposables.push(puff);

    // Crater lake.
    const geo = new THREE.CircleGeometry(v.craterRadius, 40);
    geo.rotateX(-Math.PI / 2);
    const count = geo.attributes.position.count;
    const wat = new Float32Array(count * 2).fill(1);
    // The rim vertices (all but the centre) read as shore.
    for (let i = 1; i < count; i++) wat[i * 2] = 0.55;
    geo.setAttribute('aWater', new THREE.BufferAttribute(wat, 2));
    const lava = createLavaMaterial();
    const crater = new THREE.Mesh(geo, lava);
    crater.position.set(v.x, v.craterY, v.z);
    crater.renderOrder = 2;
    this._add(crater, geo, lava);

    const glowMat = new THREE.SpriteMaterial({
      map: puff, color: 0xff5a14, transparent: true, opacity: 0.55,
      depthWrite: false, blending: THREE.AdditiveBlending
    });
    const glow = new THREE.Sprite(glowMat);
    glow.position.set(v.x, v.craterY + 5, v.z);
    glow.scale.set(v.craterRadius * 4.2, v.craterRadius * 2.4, 1);
    glow.renderOrder = 3;
    this._add(glow, glowMat);

    // Smoke: puffs that climb, swell, drift and fade, one after another.
    const puffs = [];
    for (let i = 0; i < SMOKE_PUFFS; i++) {
      const mat = new THREE.SpriteMaterial({ map: puff, transparent: true, depthWrite: false });
      const s = new THREE.Sprite(mat);
      s.renderOrder = 4;
      puffs.push(s);
      this._add(s, mat);
    }
    const hot = new THREE.Color(0x8a3a1c);
    const cold = new THREE.Color(0x2b2422);
    const animate = () => {
      const t = performance.now() * 0.001;
      lava.uniforms.uTime.value = t;
      for (let i = 0; i < puffs.length; i++) {
        const age = (t / 34 + i / puffs.length) % 1;
        const side = hash2(i, 3, 41) - 0.5;
        const s = puffs[i];
        s.position.set(
          v.x + side * (5 + age * 20) + age * age * 34,
          v.craterY + 3 + age * SMOKE_RISE,
          v.z + (hash2(i, 5, 41) - 0.5) * (5 + age * 20) + age * age * 12);
        s.scale.setScalar(9 + age * 30);
        s.material.color.copy(hot).lerp(cold, Math.min(1, age * 3));
        s.material.opacity = 0.62 * Math.min(1, age * 7) * (1 - age);
      }
    };
    animate();
    // The crater disc is never culled, so this runs every frame.
    crater.frustumCulled = false;
    crater.onBeforeRender = animate;
  }

  _add(object, ...disposables) {
    this._parent.add(object);
    this._objects.push(object);
    this._disposables.push(...disposables);
  }

  dispose() {
    for (const o of this._objects) this._parent.remove(o);
    for (const d of this._disposables) d.dispose();
    this._objects.length = 0;
    this._disposables.length = 0;
  }
}
