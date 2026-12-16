// A skeleton that dies on foot comes apart into the pieces of its OWN body:
// skull, ribcage, pelvis and the thigh and shin bones. Each piece keeps the
// model's geometry and material (so tint follows), drops from where it stood,
// tumbles, bounces and lies. Render only; a prop of DeathEffects (drawn
// through the soldier instancer). SoldierView hides the whole body while this
// runs (`view.shattered`). Models without the bone mesh (far LODs) return null
// from tryCreate and fall back to BoneBurst + the squash in SkeletonCrumble.
import * as THREE from 'three';
import { ActiveTerrain } from '../session/ActiveTerrain.js';
import { LEG_HIP_Y } from './mesh/LegBuilder.js';

const GRAVITY = 9.5;
const BOUNCE = 0.3;
const BOUNCE_FRICTION = 0.55;
const SETTLE_SPEED = 0.7;
const FLATTEN_RATE = 9;
const MAX_DELAY = 0.14;           // pieces let go one after another
const PELVIS_TOP = LEG_HIP_Y + 0.06;

const rnd = (a, b) => a + Math.random() * (b - a);

// Triangles of an indexed geometry, below / above a body-space height. Cached.
const _splits = new WeakMap();
function splitByY(geo, y) {
  let r = _splits.get(geo);
  if (r) return r;
  const pos = geo.attributes.position;
  const idx = geo.index.array;
  const low = [], high = [];
  for (let i = 0; i < idx.length; i += 3) {
    const cy = (pos.getY(idx[i]) + pos.getY(idx[i + 1]) + pos.getY(idx[i + 2])) / 3;
    const into = cy < y ? low : high;
    into.push(idx[i], idx[i + 1], idx[i + 2]);
  }
  r = { low: low.length ? subset(geo, low) : null, high: high.length ? subset(geo, high) : null };
  _splits.set(geo, r);
  return r;
}

// A compact geometry of just these triangles (own bounds, own vertices).
function subset(src, indices) {
  const map = new Map();
  const p = [], n = [], out = [];
  const sp = src.attributes.position, sn = src.attributes.normal;
  for (const v of indices) {
    let k = map.get(v);
    if (k === undefined) {
      k = map.size;
      map.set(v, k);
      p.push(sp.getX(v), sp.getY(v), sp.getZ(v));
      n.push(sn.getX(v), sn.getY(v), sn.getZ(v));
    }
    out.push(k);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3));
  g.setIndex(out);
  g.computeBoundingBox();
  return g;
}

// Transform of `obj` in `body` space.
function relTo(body, obj) {
  const m = new THREE.Matrix4();
  for (let o = obj; o && o !== body; o = o.parent) {
    o.updateMatrix();
    m.premultiply(o.matrix);
  }
  return m;
}

function inside(node, ancestors) {
  for (let o = node; o; o = o.parent) if (ancestors.includes(o)) return true;
  return false;
}

// The pieces of a body: [{ kind, parts: [{ geometry, material, rel }] }], or null.
function piecesOf(body) {
  const bones = body.children.find((c) => c.userData.goreSplit);
  if (!bones) return null;
  const { stays, head } = bones.userData.goreSplit();
  if (!stays || !head || !stays.index) return null;
  const boneRel = relTo(body, bones);
  const part = (geometry, material, rel) => ({ geometry, material, rel });

  const skull = { kind: 'head', speed: [0.6, 1.6], lift: [1.5, 3.0], spin: 8,
    parts: [part(head, bones.material, boneRel)] };
  const split = splitByY(stays, PELVIS_TOP);
  const chest = { kind: 'chest', speed: [0.2, 0.7], lift: [0.6, 1.6], spin: 3, parts: [] };
  const pelvis = { kind: 'pelvis', speed: [0.2, 0.6], lift: [0.2, 0.8], spin: 3, parts: [] };
  if (split.high) chest.parts.push(part(split.high, bones.material, boneRel));
  if (split.low) pelvis.parts.push(part(split.low, bones.material, boneRel));

  const pivots = [body.userData.legLeftPivot, body.userData.legRightPivot].filter(Boolean);
  const legs = [];
  for (const pivot of pivots) {
    pivot.traverse((o) => {
      if (!o.isMesh || !o.geometry) return;
      legs.push({ kind: 'bone', speed: [0.4, 1.2], lift: [0.3, 1.5], spin: 7,
        parts: [part(o.geometry, o.material, relTo(body, o))] });
    });
  }

  // Everything else on the body (sash, hollows) goes with the part it is on.
  const skip = [bones, body.userData.staticLegsMesh, ...pivots].filter(Boolean);
  body.traverse((o) => {
    if (!o.isMesh || !o.geometry || inside(o, skip)) return;
    const target = o.userData.goreHead ? skull : chest;
    target.parts.push(part(o.geometry, o.material, relTo(body, o)));
  });

  return [skull, chest, pelvis, ...legs].filter((p) => p.parts.length > 0);
}

// Wraps angle `a` to within PI of `around` (the short way after free spin).
function wrap(a, around = 0) {
  const t = Math.PI * 2;
  return around + (((a - around + Math.PI) % t + t) % t) - Math.PI;
}

export class SkeletonCollapse {
  // Returns the prop, or null when this model cannot be taken apart.
  static tryCreate(view) {
    const body = view.body;
    if (!body) return null;
    view.group.updateMatrixWorld(true);
    const pieces = piecesOf(body);
    if (!pieces || pieces.length < 3) return null;
    // Shield and weapon fall with the man (SoldierView hides the originals).
    const held = [];
    if (view.shield && view.soldier.hasShield) held.push(view.shield);
    if (view.shield2 && view.soldier.hasShield) held.push(view.shield2);
    if (view.weapon && !view.weaponDropped && !view.weaponSevered) held.push(view.weapon);
    for (const node of held) {
      const parts = [];
      node.traverse((o) => {
        if (o.isMesh && o.geometry) parts.push({ geometry: o.geometry, material: o.material, rel: relTo(node, o) });
      });
      if (parts.length) {
        pieces.push({ kind: 'held', speed: [0.3, 0.9], lift: [0.4, 1.2], spin: 4, parts, world: node.matrixWorld.clone() });
      }
    }
    return new SkeletonCollapse(view, pieces);
  }

  constructor(view, pieces) {
    const s = view.soldier;
    this.soldierId = s.id;
    this.group = new THREE.Group();
    this.pieces = [];
    this.done = false;
    this._dirty = true;

    const scale = view.group.scale.x || 1;
    const yaw = view.body.rotation.y;
    const sin = Math.sin(yaw), cos = Math.cos(yaw);
    const ground = ActiveTerrain.heightAt(s.pos.x, s.pos.z);

    for (const def of pieces) {
      const content = new THREE.Group();
      for (const { geometry, material, rel } of def.parts) {
        const mesh = new THREE.Mesh(geometry, material);
        mesh.matrixAutoUpdate = false;
        mesh.matrix.copy(rel);
        mesh.castShadow = false;
        content.add(mesh);
      }
      content.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(content);
      if (box.isEmpty()) continue;
      const center = box.getCenter(new THREE.Vector3());
      const size = box.getSize(new THREE.Vector3());

      const holder = new THREE.Group();
      holder.position.copy(center).negate();
      holder.add(content);
      const spin = new THREE.Group();
      spin.rotation.order = 'YXZ';
      let sc = scale, wx, wy, wz;
      if (def.world) {
        // Held things: start exactly where the model has them.
        const at = center.clone().applyMatrix4(def.world);
        const q = new THREE.Quaternion(), pos = new THREE.Vector3(), sv = new THREE.Vector3();
        def.world.decompose(pos, q, sv);
        spin.rotation.setFromQuaternion(q, 'YXZ');
        sc = sv.x;
        wx = at.x; wy = at.y; wz = at.z;
      } else {
        spin.rotation.y = yaw;
        wx = s.pos.x + (center.x * cos + center.z * sin) * scale;
        wz = s.pos.z + (-center.x * sin + center.z * cos) * scale;
        wy = ground + center.y * scale;
      }
      spin.scale.setScalar(sc);
      spin.add(holder);
      this.group.add(spin);

      // How it comes to rest: plates (shields) flat, tall bones on their
      // side, long things (weapons) as they are.
      const L = Math.max(size.x, size.y, size.z);
      let flatX = 0, flatZ = 0, half = size.y * 0.5;
      if (size.z < L * 0.25 && size.y > size.z * 3) { flatX = Math.PI / 2; half = size.z * 0.5; }
      else if (def.kind === 'chest' || size.y > Math.max(size.x, size.z) * 1.2) {
        // The ribcage always lies down, however it was leaning.
        flatZ = Math.PI / 2; half = size.x * 0.5;
      }
      else if (size.z > Math.max(size.x, size.y) * 1.5) half = Math.max(size.x, size.y) * 0.5;
      const angle = Math.random() * Math.PI * 2;
      const out = rnd(def.speed[0], def.speed[1]);
      const p = {
        spin, kind: def.kind,
        x: wx, z: wz, y: wy,
        vx: Math.sin(angle) * out,
        vz: Math.cos(angle) * out,
        vy: rnd(def.lift[0], def.lift[1]),
        spinX: rnd(-def.spin, def.spin), spinY: rnd(-def.spin, def.spin) * 0.4,
        spinZ: rnd(-def.spin, def.spin),
        rest: Math.max(0.02, half * sc),
        flatX, flatZ,
        yaw: Math.random() * Math.PI * 2,
        delay: rnd(0, MAX_DELAY),
        flying: true, bounces: 0, resting: false
      };
      spin.position.set(p.x, p.y, p.z);
      this.pieces.push(p);
    }
  }

  update(dt) {
    if (this.done || dt <= 0) return true;
    dt = Math.min(dt, 0.05);
    let moving = false;
    for (const b of this.pieces) {
      if (b.resting) continue;
      moving = true;
      if (b.delay > 0) { b.delay -= dt; continue; }
      if (b.flying) {
        b.vy -= GRAVITY * dt;
        b.x += b.vx * dt;
        b.z += b.vz * dt;
        b.y += b.vy * dt;
        const r = b.spin.rotation;
        r.x += b.spinX * dt;
        r.y += b.spinY * dt;
        r.z += b.spinZ * dt;
        const floor = ActiveTerrain.heightAt(b.x, b.z) + b.rest;
        if (b.y <= floor) {
          b.y = floor;
          if (b.bounces >= 2 || Math.abs(b.vy) < SETTLE_SPEED) {
            b.flying = false;
          } else {
            b.bounces++;
            b.vy = -b.vy * BOUNCE;
            b.vx *= BOUNCE_FRICTION;
            b.vz *= BOUNCE_FRICTION;
            b.spinX *= 0.4; b.spinY *= 0.4; b.spinZ *= 0.4;
          }
        }
      } else {
        // Settle onto the ground, sliding to a stop.
        b.vx *= 0.8; b.vz *= 0.8;
        b.x += b.vx * dt;
        b.z += b.vz * dt;
        b.y = ActiveTerrain.heightAt(b.x, b.z) + b.rest;
        const r = b.spin.rotation;
        const k = Math.min(1, FLATTEN_RATE * dt);
        r.x += (b.flatX - wrap(r.x, b.flatX)) * k;
        r.z += (b.flatZ - wrap(r.z, b.flatZ)) * k;
        r.y += (b.yaw - wrap(r.y, b.yaw)) * k;
        if (Math.abs(wrap(r.x, b.flatX) - b.flatX) < 0.02 && Math.abs(wrap(r.z, b.flatZ) - b.flatZ) < 0.02) {
          r.set(b.flatX, b.yaw, b.flatZ);
          b.resting = true;
        }
      }
      b.spin.position.set(b.x, b.y, b.z);
    }
    if (moving) this._dirty = true;
    else this.done = true;
    return true;
  }
}
