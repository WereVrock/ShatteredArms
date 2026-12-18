// A skeleton that dies on foot falls apart: its bones (long bones, ribs, a
// skull with a jaw) fly out of the body, bounce once or twice and lie on the
// ground. Render only; a prop of DeathEffects (drawn through the soldier
// instancer like a planted weapon). The body itself sinks away meanwhile
// (SkeletonCrumble.js).
import * as THREE from 'three';
import { ActiveTerrain } from '../session/ActiveTerrain.js';

const GRAVITY = 9.5;
const BOUNCE = 0.32;
const BOUNCE_FRICTION = 0.55;
const SETTLE_SPEED = 0.7;
const FLATTEN_RATE = 9;

const LONG_BONES = 6;   // arms and legs
const RIBS = 4;
const BONE_COLOURS = [0xd9d2bb, 0xc4bba0, 0xb3a98c];

let shared = null;
function parts() {
  if (shared) return shared;
  shared = {
    long: new THREE.CylinderGeometry(0.016, 0.016, 0.3, 5),
    knob: new THREE.SphereGeometry(0.03, 6, 4),
    rib: new THREE.CylinderGeometry(0.011, 0.011, 0.16, 4),
    skull: new THREE.SphereGeometry(0.075, 8, 6),
    jaw: new THREE.BoxGeometry(0.075, 0.025, 0.07),
    mats: BONE_COLOURS.map((c) => new THREE.MeshLambertMaterial({ color: c }))
  };
  return shared;
}

const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
const rnd = (a, b) => a + Math.random() * (b - a);

// One flying bone: `pivot` is spun about its centre; `rest` is its height
// above the ground when it lies flat.
export function makeBone(kind) {
  const p = parts();
  const mat = pick(p.mats);
  const pivot = new THREE.Group();
  let rest;
  if (kind === 'skull') {
    pivot.add(new THREE.Mesh(p.skull, mat));
    const jaw = new THREE.Mesh(p.jaw, mat);
    jaw.position.set(0, -0.075, 0.025);
    pivot.add(jaw);
    rest = 0.075;
  } else if (kind === 'rib') {
    const rib = new THREE.Mesh(p.rib, mat);
    rib.scale.y = rnd(0.8, 1.3);
    pivot.add(rib);
    rest = 0.012;
  } else {
    const len = rnd(0.7, 1.15);
    const shaft = new THREE.Mesh(p.long, mat);
    shaft.scale.y = len;
    pivot.add(shaft);
    for (const s of [-1, 1]) {
      const knob = new THREE.Mesh(p.knob, mat);
      knob.position.y = s * 0.15 * len;
      pivot.add(knob);
    }
    rest = 0.03;
  }
  return { pivot, kind, rest };
}

export class BoneBurst {
  // `soldier`: the dying skeleton (position and id are read once).
  constructor(soldier) {
    this.soldierId = soldier.id;
    this.group = new THREE.Group();
    this.bones = [];
    this.done = false;
    this._dirty = true;

    const kinds = ['skull'];
    for (let i = 0; i < LONG_BONES; i++) kinds.push('long');
    for (let i = 0; i < RIBS; i++) kinds.push('rib');

    for (const kind of kinds) {
      const bone = makeBone(kind);
      const angle = Math.random() * Math.PI * 2;
      const out = rnd(0.5, 1.9);
      const ground = ActiveTerrain.heightAt(soldier.pos.x, soldier.pos.z);
      Object.assign(bone, {
        x: soldier.pos.x + Math.sin(angle) * 0.1,
        z: soldier.pos.z + Math.cos(angle) * 0.1,
        // Skull and ribs start high, leg bones low.
        y: ground + (kind === 'skull' ? rnd(1.3, 1.6) : kind === 'rib' ? rnd(0.9, 1.3) : rnd(0.2, 1.2)),
        vx: Math.sin(angle) * out,
        vz: Math.cos(angle) * out,
        vy: rnd(0.4, 2.6),
        spinX: rnd(-9, 9), spinY: rnd(-9, 9), spinZ: rnd(-9, 9),
        yaw: Math.random() * Math.PI * 2,
        bounces: 0,
        resting: false
      });
      bone.pivot.rotation.set(rnd(0, 6), rnd(0, 6), rnd(0, 6));
      this.bones.push(bone);
      this.group.add(bone.pivot);
      this._place(bone);
    }
  }

  _place(b) {
    b.pivot.position.set(b.x, b.y, b.z);
  }

  update(dt) {
    if (this.done || dt <= 0) return true;
    dt = Math.min(dt, 0.05);
    let moving = false;
    for (const b of this.bones) {
      if (b.resting) continue;
      moving = true;
      if (b.flying !== false) {
        b.vy -= GRAVITY * dt;
        b.x += b.vx * dt;
        b.z += b.vz * dt;
        b.y += b.vy * dt;
        b.pivot.rotation.x += b.spinX * dt;
        b.pivot.rotation.y += b.spinY * dt;
        b.pivot.rotation.z += b.spinZ * dt;
        const floor = ActiveTerrain.heightAt(b.x, b.z) + b.rest;
        if (b.y <= floor) {
          b.y = floor;
          if (b.bounces >= 2 || Math.abs(b.vy) < SETTLE_SPEED) {
            b.flying = false;      // lie down: spin stops, the bone flattens
          } else {
            b.bounces++;
            b.vy = -b.vy * BOUNCE;
            b.vx *= BOUNCE_FRICTION;
            b.vz *= BOUNCE_FRICTION;
            b.spinX *= 0.4; b.spinY *= 0.4; b.spinZ *= 0.4;
          }
        }
      } else {
        // Flatten toward lying on the ground, sliding to a stop.
        b.vx *= 0.8; b.vz *= 0.8;
        b.x += b.vx * dt;
        b.z += b.vz * dt;
        b.y = ActiveTerrain.heightAt(b.x, b.z) + b.rest;
        const r = b.pivot.rotation;
        const k = Math.min(1, FLATTEN_RATE * dt);
        const flatZ = b.kind === 'skull' ? 0 : Math.PI / 2;
        r.x += (0 - wrap(r.x)) * k;
        r.z += (flatZ - wrap(r.z, flatZ)) * k;
        r.y += (b.yaw - wrap(r.y, b.yaw)) * k;
        if (Math.abs(wrap(r.x)) < 0.02 && Math.abs(wrap(r.z, flatZ) - flatZ) < 0.02) {
          r.set(0, b.yaw, flatZ);
          b.resting = true;
        }
      }
      this._place(b);
    }
    if (moving) this._dirty = true;
    else this.done = true;
    return true;
  }
}

// Wraps angle `a` to within PI of `around`, so the flatten lerp takes the
// short way round after free spinning.
function wrap(a, around = 0) {
  const t = Math.PI * 2;
  return around + (((a - around + Math.PI) % t + t) % t) - Math.PI;
}
