// A skeleton raised by its Animator (sim/Animators.js sets soldier.conjured)
// does not just appear: it lies as a heap of bones inside the ground, the bones
// shake, climb out and fly together, and the body grows out of the earth as
// they join. Render only. The terrain is opaque, so lowering the model below
// the ground is what hides it. SoldierView owns one ConjureFx per risen man.
import * as THREE from 'three';
import { makeBone } from './BoneBurst.js';
import { ActiveTerrain } from '../session/ActiveTerrain.js';

export const CONJURE_SECONDS = 2.6;

const HEAP_END = 0.3;       // bones lie and tremble until here (fraction)
const JOIN_END = 0.82;      // bones have flown into the body here
const BODY_FROM = 0.2;      // the body starts to rise here
const BONES = ['skull', 'long', 'long', 'long', 'long', 'long', 'long', 'rib', 'rib', 'rib', 'rib'];

const clamp01 = (v) => Math.max(0, Math.min(1, v));
const ease = (t) => t * t * (3 - 2 * t);
const rnd = (a, b) => a + Math.random() * (b - a);

// Seeded-looking spread without a shared RNG: stable per bone index.
function spread(i, k) {
  return ((Math.sin(i * 12.9898 + k * 78.233) * 43758.5453) % 1 + 1) % 1;
}

// How far below the ground the body starts, and how much of it has risen.
export function conjureBodyDepth(p, depth = 1.9) {
  return (1 - ease(clamp01((p - BODY_FROM) / (JOIN_END - BODY_FROM)))) * depth;
}

// Scale of the body: a squashed heap that grows to full height (the reverse of
// SkeletonCrumble). Returns [sx, sy, sz].
export function conjureBodyScale(p, seed = 0) {
  const e = ease(clamp01((p - BODY_FROM) / (JOIN_END - BODY_FROM)));
  const wobble = Math.sin(p * 30 + seed) * 0.06 * (1 - e);
  return [0.55 + 0.45 * e + wobble, 0.1 + 0.9 * e, 0.55 + 0.45 * e - wobble];
}

export class ConjureFx {
  constructor(scene, soldier) {
    this.scene = scene;
    this.group = new THREE.Group();
    this.bones = BONES.map((kind, i) => {
      const bone = makeBone(kind);
      const a = spread(i, 1) * Math.PI * 2;
      const r = 0.12 + spread(i, 2) * 0.5;
      bone.a = a;
      bone.sx = Math.sin(a) * r;
      bone.sz = Math.cos(a) * r;
      bone.yaw = spread(i, 3) * Math.PI * 2;
      bone.spin = (spread(i, 4) - 0.5) * 14;
      bone.endR = 0.1 + spread(i, 5) * 0.12;
      bone.endY = kind === 'skull' ? 1 : kind === 'rib' ? 0.62 + spread(i, 6) * 0.12 : 0.15 + spread(i, 6) * 0.55;
      this.group.add(bone.pivot);
      return bone;
    });
    scene.add(this.group);
    this.soldier = soldier;
  }

  // `p` runs 0..1 over CONJURE_SECONDS; `headY` is the skull's height when joined.
  update(p, headY, time) {
    const s = this.soldier;
    const ground = ActiveTerrain.heightAt(s.pos.x, s.pos.z);
    const q = ease(clamp01((p - HEAP_END) / (JOIN_END - HEAP_END)));
    this.group.visible = p < JOIN_END;
    // Trembling heap: the bones jitter in place before they climb out.
    const shake = p < HEAP_END ? 0.02 + 0.03 * (p / HEAP_END) : 0;
    for (const b of this.bones) {
      const jx = Math.sin(time * 41 + b.a * 7) * shake;
      const jz = Math.cos(time * 37 + b.a * 5) * shake;
      const sx = s.pos.x + b.sx + jx;
      const sz = s.pos.z + b.sz + jz;
      const sy = ground + b.rest * (p < HEAP_END ? 0.3 + 0.7 * (p / HEAP_END) : 1);
      const ex = s.pos.x + Math.sin(b.a) * b.endR;
      const ez = s.pos.z + Math.cos(b.a) * b.endR;
      const ey = ground + (b.kind === 'skull' ? headY : b.endY * headY);
      const arc = Math.sin(Math.PI * q) * 0.5;
      b.pivot.position.set(sx + (ex - sx) * q, sy + (ey - sy) * q + arc, sz + (ez - sz) * q);
      // Lying flat (see BoneBurst), spinning in the air, upright when joined.
      const flatZ = b.kind === 'skull' ? 0 : Math.PI / 2;
      const spin = b.spin * Math.sin(Math.PI * q) * 1.4;
      b.pivot.rotation.set(spin * 0.6, b.yaw + spin, flatZ * (1 - q));
    }
  }

  dispose() {
    this.scene.remove(this.group);
  }
}
