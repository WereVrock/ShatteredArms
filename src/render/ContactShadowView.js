import * as THREE from 'three';

// A soft dark blob under every standing soldier. The sun's shadow map skips
// thin parts (legs, shafts), so the cast shadow starts at the torso and
// leaves the feet looking unanchored; this fills in the contact point.
// One InstancedMesh, rebuilt from the soldier list each frame. Render only.

const RANGE = 80;            // from the camera target
const BASE_RADIUS = 0.62;   // foot soldier
const LIFT = 0.03;           // above the ground, in front of grass and heaps
const OPACITY = 0.6;
const FOOT_X = [-0.18, 0.18];     // chargob hoof offsets (LEG_X * scale)
const FOOT_Z = [-0.33, 0.32];
const FOOT_RADIUS = 0.2;          // small: blobs must not merge into one lump

let blobTexture = null;
function blob() {
  if (blobTexture) return blobTexture;
  const N = 64;
  const data = new Uint8Array(N * N * 4).fill(0);
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const d = Math.hypot(x + 0.5 - N / 2, y + 0.5 - N / 2) / (N / 2);
      const a = Math.max(0, 1 - d);
      data[(y * N + x) * 4 + 3] = Math.round(a * a * 255);
    }
  }
  blobTexture = new THREE.DataTexture(data, N, N, THREE.RGBAFormat);
  blobTexture.magFilter = blobTexture.minFilter = THREE.LinearFilter;
  blobTexture.needsUpdate = true;
  return blobTexture;
}

function sizeOf(soldier) {
  const def = soldier.unitTypeDef;
  if (!def) return 1;
  if (def.chargob && soldier.radius > 0.45) return 2.2;
  if (def.mountType === 'hound') return 1.1;
  return def.mountType ? 1.8 : 1;
}

const _dummy = new THREE.Object3D();

export class ContactShadowView {
  constructor(scene) {
    const geo = new THREE.PlaneGeometry(2, 2);
    geo.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({
      color: 0x000000,
      map: blob(),
      transparent: true,
      opacity: OPACITY,
      depthWrite: false,
      fog: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2
    });
    this._scene = scene;
    this._capacity = 1024;
    this._mesh = this._makeMesh(geo, mat, this._capacity);
    this._geo = geo;
    this._mat = mat;
  }

  _makeMesh(geo, mat, capacity) {
    const mesh = new THREE.InstancedMesh(geo, mat, capacity);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.count = 0;
    mesh.frustumCulled = false;
    mesh.renderOrder = 3;
    this._scene.add(mesh);
    return mesh;
  }

  update(terrain, soldiers, focus, heightAt) {
    if (soldiers.length * 4 > this._capacity) {
      this._scene.remove(this._mesh);
      this._mesh.dispose();
      this._capacity = Math.max(this._capacity * 2, soldiers.length * 4);
      this._mesh = this._makeMesh(this._geo, this._mat, this._capacity);
    }
    let n = 0;
    for (let i = 0; i < soldiers.length; i++) {
      const s = soldiers[i];
      if (s.state === 'dead' || s.beastDetached || s.airborneTicksLeft > 0) continue;
      const x = s.pos.x;
      const z = s.pos.z;
      if (Math.abs(x - focus.x) > RANGE || Math.abs(z - focus.z) > RANGE) continue;
      const def = s.unitTypeDef;
      if (def && def.mountType === 'chargob' && n + 5 <= this._capacity) {
        // Beast: the sun shadow skips the legs, so give each hoof its own blob
        // (offsets match ChargobBeastBuilder LEG_X / LEG_Z at CHARGOB_SCALE).
        const sn = Math.sin(s.facing || 0), cs = Math.cos(s.facing || 0);
        const k = 1;   // the beast model is the same size whatever the unit radius
        for (const lx of FOOT_X) {
          for (const lz of FOOT_Z) {
            const fx = x + (lx * cs + lz * sn) * k;
            const fz = z + (-lx * sn + lz * cs) * k;
            _dummy.position.set(fx, heightAt(fx, fz) + LIFT, fz);
            _dummy.scale.set(FOOT_RADIUS * k, 1, FOOT_RADIUS * k);
            _dummy.updateMatrix();
            this._mesh.setMatrixAt(n++, _dummy.matrix);
          }
        }
        continue;
      }
      const r = BASE_RADIUS * sizeOf(s);
      _dummy.position.set(x, heightAt(x, z) + LIFT, z);
      _dummy.scale.set(r, 1, r);
      _dummy.updateMatrix();
      this._mesh.setMatrixAt(n++, _dummy.matrix);
    }
    this._mesh.count = n;
    this._mesh.visible = n > 0;
    if (n > 0) this._mesh.instanceMatrix.needsUpdate = true;
  }
}
