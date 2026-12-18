// ===== StuckArrows.js =====
// Arrows that stay where they ended: in the ground, in a shield, in a body.
// Render only. The sim reports each arrow's end as an `arrow` payload on its
// 'arrowLanded' / 'block' / 'hit' events (sim/ProjectileSystem._impact).
//
// GROUND arrows share one InstancedMesh (up to MAX_GROUND). Setting
// `groundArrows`: none | permanent | momentary (1 s) | temporary (10 s). A
// timed arrow stays solid for HOLD_FRACTION of its life, then fades out
// (per-instance alpha, see _makeMaterial).
//
// SOLDIER and SHIELD arrows are ordinary meshes in the scene, placed every
// frame from the soldier's view pose (position + quaternion), NOT parented to
// the view: SoldierInstancer detaches and re-walks soldier trees, so anything
// hung on one would be instanced and replayed from its cache. Following the
// view's quaternion makes the arrows fall with the corpse. Setting
// `soldierArrows` (on/off, live).
import * as THREE from 'three';
import { createArrowProjectile } from './mesh/ArrowBuilder.js';
import { ActiveTerrain } from '../session/ActiveTerrain.js';
import { GraphicsMode } from './GraphicsMode.js';
import { crumbles } from './SkeletonCrumble.js';

const MAX_GROUND = 3000;
const MAX_ATTACHED = 500;
const MAX_PER_SOLDIER = 6;

// Arrow mesh extents along its own +Z (see ArrowBuilder): the head tip.
const TIP = 0.305;
const GROUND_EMBED = 0.13;
// Deep enough that the whole head is inside the body: a stuck arrow shows
// shaft and fletching only (see _headlessGeometry).
const BODY_EMBED = 0.14;
const SHIELD_EMBED = 0.045;
// An arrow that lands at a shallow angle lies on the ground instead of
// standing in it. These count as FLAT and are the first to go at the cap.
const FLAT_PITCH = 0.35;
const FLAT_LIFT = 0.012;

// A soldier who stands idle this long loses one arrow, then one more every
// IDLE_SECONDS: it works loose, breaks and drops. Being shot at, or shooting,
// is not idle (touch()).
const IDLE_SECONDS = 5;
const GRAVITY = 9.8;
const MAX_FALLING = 60;

const LIFE = { momentary: 1, temporary: 10 };
const HOLD_FRACTION = 0.6;

// Body zone as fractions of the model's own size: the torso, not legs or head.
const TORSO_LOW = 0.35;
const TORSO_HIGH = 0.78;
const _box = new THREE.Box3();
const _bounds = new WeakMap();   // view.body -> { r, minY, h }

// Size of the soldier from his real model, so goblins, dwarves, trolls and
// riders all get arrows ON the body instead of in the air beside it.
function bodyBounds(view) {
  const body = view.body;
  let b = _bounds.get(body);
  if (b) return b;
  const g = view.group;
  body.updateWorldMatrix(true, true);
  _box.setFromObject(body);
  const empty = _box.isEmpty();
  const sx = empty ? 0.5 : _box.max.x - _box.min.x;
  const sz = empty ? 0.5 : _box.max.z - _box.min.z;
  const h = empty ? 1.7 : Math.max(0.4, _box.max.y - _box.min.y);
  b = {
    r: Math.min(1.2, Math.max(0.1, 0.2 * (sx + sz))),
    minY: empty ? 0 : _box.min.y - g.position.y,
    h
  };
  if (!empty) {
    const t = torsoExtent(body);
    if (t) { b.rx = t.rx; b.rz = t.rz; b.cx = t.cx; b.cz = t.cz; }
  }
  if (g.quaternion.w > 0.999) _bounds.set(body, b);   // upright reading only
  return b;
}

// Half-widths of the torso itself, from the body's own vertices in the torso
// height band. A percentile, not the box, so arms and gear hanging off the
// sides do not push the arrow out into the air (thin skeletons especially).
// Runs once per body (cached by bodyBounds). Result is in the body's own frame
// (x right of facing, z forward), which is the facing frame _stickBody uses.
const _p = new THREE.Vector3();
const _bm = new THREE.Matrix4();
const _bInv = new THREE.Matrix4();
function torsoExtent(body) {
  body.updateWorldMatrix(true, true);
  _bInv.copy(body.matrixWorld).invert();
  const pts = [];
  let lo = Infinity, hi = -Infinity;
  body.traverse((o) => {
    if (!o.isMesh || !o.visible || o.isInstancedMesh) return;
    const pos = o.geometry && o.geometry.attributes.position;
    if (!pos) return;
    _bm.multiplyMatrices(_bInv, o.matrixWorld);
    for (let i = 0; i < pos.count; i += 2) {
      _p.fromBufferAttribute(pos, i).applyMatrix4(_bm);
      pts.push(_p.x, _p.y, _p.z);
      if (_p.y < lo) lo = _p.y;
      if (_p.y > hi) hi = _p.y;
    }
  });
  if (pts.length < 36) return null;
  const yLo = lo + (hi - lo) * TORSO_LOW, yHi = lo + (hi - lo) * TORSO_HIGH;
  const xs = [], zs = [];
  for (let i = 0; i < pts.length; i += 3) {
    if (pts[i + 1] < yLo || pts[i + 1] > yHi) continue;
    xs.push(pts[i]); zs.push(pts[i + 2]);
  }
  if (xs.length < 12) return null;
  const q = (arr, f) => { arr.sort((u, v) => u - v); return arr[Math.min(arr.length - 1, Math.floor(arr.length * f))]; };
  const cx = q(xs.slice(), 0.5), cz = q(zs.slice(), 0.5);
  const ax = xs.map(x => Math.abs(x - cx)), az = zs.map(z => Math.abs(z - cz));
  return { rx: Math.max(0.05, q(ax, 0.75)), rz: Math.max(0.04, q(az, 0.75)), cx, cz };
}
const SHIELD_HALF_W = 0.16;
const SHIELD_HALF_H = 0.2;
const SHIELD_FACE_Z = 0.03;
// Long spearmen's round buckler (ShieldBuilder createBuckler): radius, face.
const BUCKLER_R = 0.15;
const BUCKLER_FACE_Z = 0.022;

const _q = new THREE.Quaternion();
const _qYaw = new THREE.Quaternion();
const _qPitch = new THREE.Quaternion();
const _qInv = new THREE.Quaternion();
const _v = new THREE.Vector3();
const _m = new THREE.Matrix4();
const _one = new THREE.Vector3(1, 1, 1);
const _zero = new THREE.Vector3(0, 0, 0);
const _Y = new THREE.Vector3(0, 1, 0);
const _X = new THREE.Vector3(1, 0, 0);

// The arrow without its steel head: a stuck arrow's head is inside whatever
// it hit. Head triangles are found by their vertex colour (ArrowBuilder).
function headlessGeometry(src) {
  const geo = src.clone();
  const col = geo.attributes.color;
  const head = new THREE.Color(0xaaaaaa);
  const isHead = (i) => Math.abs(col.getX(i) - head.r) < 0.01
    && Math.abs(col.getY(i) - head.g) < 0.01 && Math.abs(col.getZ(i) - head.b) < 0.01;
  const idx = geo.index.array;
  const keep = [];
  for (let i = 0; i < idx.length; i += 3) {
    if (!isHead(idx[i])) keep.push(idx[i], idx[i + 1], idx[i + 2]);
  }
  geo.setIndex(keep);
  return geo;
}

function dirOf(yaw, pitch, out) {
  const c = Math.cos(pitch);
  return out.set(c * Math.sin(yaw), Math.sin(pitch), c * Math.cos(yaw));
}

export class StuckArrows {
  constructor(scene) {
    this.scene = scene;
    this._time = 0;

    // Own copy: it carries the extra per-instance aFade attribute.
    const geo = createArrowProjectile().geometry.clone();
    this._mat = this._makeMaterial();
    this._ground = new THREE.InstancedMesh(geo, this._mat, MAX_GROUND);
    this._ground.frustumCulled = false;
    this._ground.castShadow = false;
    this._ground.receiveShadow = false;
    this._ground.count = 0;
    this._fadeAttr = new THREE.InstancedBufferAttribute(new Float32Array(MAX_GROUND).fill(1), 1);
    this._fadeAttr.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('aFade', this._fadeAttr);
    scene.add(this._ground);

    this._birth = new Float32Array(MAX_GROUND);
    this._life = new Float32Array(MAX_GROUND);   // Infinity = permanent
    this._used = new Uint8Array(MAX_GROUND);
    this._flat = new Uint8Array(MAX_GROUND);
    this._holes = [];          // expired slots to reuse
    this._next = 0;
    this._timed = new Set();   // slots that fade

    this._attached = [];       // { mesh, soldierId, anchor, local, yaw, pitch }
    this._idle = new Map();    // soldierId -> seconds idle
    this._falling = [];        // { mesh, vel, spin }
    this._attachedMat = new THREE.MeshLambertMaterial({ vertexColors: true });
    this._plainGeo = headlessGeometry(createArrowProjectile().geometry);
  }

  // Per-instance alpha without a second material per arrow.
  _makeMaterial() {
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true, transparent: true });
    mat.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', 'attribute float aFade;\nvarying float vFade;\n#include <common>')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFade = aFade;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', 'varying float vFade;\n#include <common>')
        .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.a *= vFade;');
    };
    return mat;
  }

  // ---- events --------------------------------------------------------------

  // Under fire / firing: not idle.
  touch(soldierId) {
    if (soldierId != null) this._idle.delete(soldierId);
  }

  onEvent(event, defenderView) {
    if (event.type === 'hit' || event.type === 'block') this.touch(event.defenderId);
    const a = event.arrow;
    if (!a) return;
    if (event.type === 'arrowLanded') this._landOnGround(a);
    else if (event.type === 'block') this._stickShield(a, defenderView);
    else if (event.type === 'hit') this._stickBody(a, defenderView);
  }

  // ---- ground --------------------------------------------------------------

  _landOnGround(a) {
    const mode = GraphicsMode.groundArrows;
    if (mode === 'none') return;
    const terrain = ActiveTerrain.get();
    // Water and rock do not hold an arrow.
    if (terrain && terrain.isBlocked && terrain.isBlocked(a.x, a.z)) return;
    const gy = ActiveTerrain.heightAt(a.x, a.z);
    const flat = Math.abs(a.pitch) < FLAT_PITCH;
    // Flat: horizontal along the ground, resting on it. Else keep its dive.
    const pitch = flat ? 0 : Math.min(a.pitch, -FLAT_PITCH);
    const d = dirOf(a.yaw, pitch, _v);
    const k = flat ? 0 : GROUND_EMBED - TIP;
    _qYaw.setFromAxisAngle(_Y, a.yaw);
    _qPitch.setFromAxisAngle(_X, -pitch);
    _q.copy(_qYaw).multiply(_qPitch);
    _m.compose(new THREE.Vector3(a.x + d.x * k, gy + d.y * k + (flat ? FLAT_LIFT : 0), a.z + d.z * k), _q, _one);

    const slot = this._takeSlot();
    this._flat[slot] = flat ? 1 : 0;
    this._timed.delete(slot);
    this._ground.setMatrixAt(slot, _m);
    this._ground.instanceMatrix.needsUpdate = true;
    this._fadeAttr.setX(slot, 1);
    this._fadeAttr.needsUpdate = true;
    this._used[slot] = 1;
    this._birth[slot] = this._time;
    const life = LIFE[mode];
    this._life[slot] = life === undefined ? Infinity : life;
    if (life !== undefined) this._timed.add(slot);
    this._ground.count = Math.max(this._ground.count, slot + 1);
  }

  // Next free slot. At the cap, the oldest FLAT arrow goes first (they read
  // least), else the oldest of all. Ring order = age order.
  _takeSlot() {
    if (this._ground.count < MAX_GROUND) {
      // Reuse a hole left by an expired arrow before growing.
      return this._holes.length ? this._holes.pop() : this._ground.count;
    }
    for (let i = 0; i < MAX_GROUND; i++) {
      const slot = (this._next + i) % MAX_GROUND;
      if (!this._used[slot] || this._flat[slot]) { this._next = (slot + 1) % MAX_GROUND; return slot; }
    }
    const slot = this._next;
    this._next = (slot + 1) % MAX_GROUND;
    return slot;
  }

  _freeSlot(slot) {
    if (this._used[slot]) this._holes.push(slot);
    this._used[slot] = 0;
    this._timed.delete(slot);
    _m.compose(_zero, _q.identity(), _zero);
    this._ground.setMatrixAt(slot, _m);
    this._ground.instanceMatrix.needsUpdate = true;
  }

  _clearGround() {
    for (let i = 0; i < this._ground.count; i++) if (this._used[i]) this._freeSlot(i);
    this._ground.count = 0;
    this._next = 0;
    this._holes.length = 0;
    this._timed.clear();
  }

  // ---- soldiers and shields -----------------------------------------------

  // Arrow end -> point on the soldier, in the facing frame (Ry(facing) of the
  // view group): x right of facing... same axes as the group, yaw removed.
  _stickBody(a, view) {
    if (!view || !GraphicsMode.soldierArrows) return;
    const s = view.soldier;
    const g = view.group;
    _qInv.copy(g.quaternion).invert();
    _v.set(a.x - g.position.x, a.y - g.position.y, a.z - g.position.z).applyQuaternion(_qInv);
    _v.applyAxisAngle(_Y, -s.facing);
    // On the side of his torso the arrow came from, at his own size.
    const yawRel = a.yaw - s.facing;
    const b = bodyBounds(view);
    const lo = b.minY + b.h * TORSO_LOW;
    const hi = b.minY + b.h * TORSO_HIGH;
    if (b.rx !== undefined) {
      _v.set(b.cx - Math.sin(yawRel) * b.rx, Math.min(hi, Math.max(lo, _v.y)), b.cz - Math.cos(yawRel) * b.rz);
    } else {
      _v.set(-Math.sin(yawRel) * b.r, Math.min(hi, Math.max(lo, _v.y)), -Math.cos(yawRel) * b.r);
    }
    this._attach(view, 'body', _v, a, s.facing, BODY_EMBED);
  }

  _stickShield(a, view) {
    if (!view || !GraphicsMode.soldierArrows || !view.shield) return;
    const sh = view.shield;
    const g = view.group;
    _qInv.copy(g.quaternion).invert();
    _v.set(a.x - g.position.x, a.y - g.position.y, a.z - g.position.z).applyQuaternion(_qInv);
    _v.sub(sh.position).applyAxisAngle(_Y, -sh.rotation.y);
    const t = view.soldier.unitTypeDef;
    if (t.shieldStance === true && t.fullShield !== true && view.soldier.bodyVariant !== 'hobgoblin'
        && !String(view.soldier.bodyVariant).startsWith('goblin')) {
      // Small round shield: keep the arrow on the disc.
      const len = Math.hypot(_v.x, _v.y);
      if (len > BUCKLER_R) { _v.x *= BUCKLER_R / len; _v.y *= BUCKLER_R / len; }
      _v.z = BUCKLER_FACE_Z * sh.scale.z;
    } else {
      const hw = SHIELD_HALF_W * sh.scale.x, hh = SHIELD_HALF_H * sh.scale.y;
      _v.x = Math.max(-hw, Math.min(hw, _v.x));
      _v.y = Math.max(-hh, Math.min(hh, _v.y));
      _v.z = SHIELD_FACE_Z * sh.scale.z;
    }
    this._attach(view, 'shield', _v, a, sh.rotation.y, SHIELD_EMBED);
  }

  _attach(view, anchor, contact, a, frameYaw, embed) {
    const id = view.soldier.id;
    let mine = 0;
    for (const r of this._attached) if (r.soldierId === id) mine++;
    if (mine >= MAX_PER_SOLDIER) {
      const i = this._attached.findIndex(r => r.soldierId === id);
      this._drop(i);
    }
    if (this._attached.length >= MAX_ATTACHED) this._drop(0);

    const yaw = a.yaw - frameYaw;
    const d = dirOf(yaw, a.pitch, new THREE.Vector3());
    const k = embed - TIP;
    const mesh = new THREE.Mesh(this._plainGeo, this._attachedMat);
    mesh.castShadow = false;
    mesh.frustumCulled = false;
    mesh.rotation.order = 'YXZ';
    this.scene.add(mesh);
    this._attached.push({
      mesh, soldierId: id, anchor,
      local: new THREE.Vector3(contact.x + d.x * k, contact.y + d.y * k, contact.z + d.z * k),
      yaw, pitch: a.pitch
    });
  }

  _drop(i) {
    const r = this._attached[i];
    if (!r) return;
    this.scene.remove(r.mesh);
    this._attached.splice(i, 1);
  }

  // The arrow works loose and drops, turning as it falls.
  _shake(i) {
    const r = this._attached[i];
    if (!r) return;
    this._attached.splice(i, 1);
    if (this._falling.length >= MAX_FALLING) {
      this.scene.remove(this._falling.shift().mesh);
    }
    this._falling.push({
      mesh: r.mesh,
      vel: new THREE.Vector3((Math.random() - 0.5) * 0.4, 0.3, (Math.random() - 0.5) * 0.4),
      spin: (Math.random() - 0.5) * 6
    });
  }

  _updateFalling(dt) {
    for (let i = this._falling.length - 1; i >= 0; i--) {
      const f = this._falling[i];
      const m = f.mesh;
      f.vel.y -= GRAVITY * dt;
      m.position.addScaledVector(f.vel, dt);
      m.rotateX(f.spin * dt);
      const gy = ActiveTerrain.heightAt(m.position.x, m.position.z);
      if (m.position.y <= gy + 0.03) {
        this.scene.remove(m);
        this._falling.splice(i, 1);
        // It ends lying on the ground, like any flat arrow.
        const yaw = new THREE.Euler().setFromQuaternion(m.quaternion, 'YXZ').y;
        this._landOnGround({ x: m.position.x, y: gy, z: m.position.z, yaw, pitch: 0 });
      }
    }
  }

  // One arrow per IDLE_SECONDS for every soldier standing about.
  _updateIdle(dt, views) {
    const seen = new Set();
    for (const r of this._attached) seen.add(r.soldierId);
    for (const id of Array.from(this._idle.keys())) if (!seen.has(id)) this._idle.delete(id);
    if (!(dt > 0)) return;
    for (const id of seen) {
      const s = views.get(id)?.soldier;
      if (!s || s.state !== 'idle' || s.movedThisTick) { this._idle.delete(id); continue; }
      const t = (this._idle.get(id) || 0) + dt;
      if (t < IDLE_SECONDS) { this._idle.set(id, t); continue; }
      this._idle.set(id, t - IDLE_SECONDS);
      const i = this._attached.findIndex(r => r.soldierId === id);
      if (i >= 0) this._shake(i);
    }
  }

  // ---- per frame -----------------------------------------------------------

  update(deltaSeconds, views) {
    this._time += deltaSeconds > 0 ? deltaSeconds : 0;

    if (GraphicsMode.groundArrows === 'none' && this._ground.count > 0) this._clearGround();

    if (this._timed.size > 0) {
      let touched = false;
      for (const slot of Array.from(this._timed)) {
        const age = this._time - this._birth[slot];
        const life = this._life[slot];
        if (age >= life) { this._freeSlot(slot); touched = true; continue; }
        const hold = life * HOLD_FRACTION;
        if (age > hold) {
          this._fadeAttr.setX(slot, 1 - (age - hold) / (life - hold));
          touched = true;
        }
      }
      if (touched) this._fadeAttr.needsUpdate = true;
    }

    this._updateIdle(deltaSeconds, views);
    this._updateFalling(deltaSeconds > 0 ? deltaSeconds : 0);

    const on = GraphicsMode.soldierArrows;
    const keepCorpses = GraphicsMode.permanentCorpses;
    for (let i = this._attached.length - 1; i >= 0; i--) {
      const r = this._attached[i];
      const view = views.get(r.soldierId);
      const s = view && view.soldier;
      const gone = !on || !view
        || (r.anchor === 'shield' && (!view.shield || !s.hasShield))
        || (s.state === 'dead' && view.deathProgress >= 1 && !keepCorpses);
      if (gone) { this._drop(i); continue; }

      const g = view.group;
      let frameYaw = s.facing;
      _v.copy(r.local);
      // A dying skeleton crumbles (its body squashes) or bursts into loose
      // bones: the arrows in it must sink with the heap or fall, not hang.
      // A shattered skeleton hides body AND shield: every arrow in it falls.
      if (view.shattered && view.deathProgress > 0) { this._shake(i); continue; }
      if (r.anchor === 'body' && view.deathProgress > 0 && crumbles(s, view.horseBase)) {
        const bs = view.body.scale;
        _v.set(_v.x * bs.x, _v.y * bs.y, _v.z * bs.z);
      }
      if (r.anchor === 'shield') {
        frameYaw = view.shield.rotation.y;
        _v.applyAxisAngle(_Y, frameYaw).add(view.shield.position);
      } else {
        _v.applyAxisAngle(_Y, frameYaw);
      }
      _v.applyQuaternion(g.quaternion).add(g.position);
      r.mesh.position.copy(_v);
      _qYaw.setFromAxisAngle(_Y, frameYaw + r.yaw);
      _qPitch.setFromAxisAngle(_X, -r.pitch);
      r.mesh.quaternion.copy(g.quaternion).multiply(_qYaw).multiply(_qPitch);
      r.mesh.visible = g.visible !== false;
    }
  }

  dispose() {
    this._clearGround();
    this.scene.remove(this._ground);
    this._ground.dispose();
    this._mat.dispose();
    while (this._attached.length) this._drop(0);
    for (const f of this._falling) this.scene.remove(f.mesh);
    this._falling.length = 0;
    this._attachedMat.dispose();
  }
}
