// Cuts on a horse: its head, or one leg. Same return shape as FootCuts.
// `ctx.fallX` is the way the horse's back goes down, so its legs point the
// other way.
import * as THREE from 'three';
import { makeCap, mirror, hide, addStump } from './GoreParts.js';
import { takeHead } from './HeadCut.js';

const LEG_KEYS = ['fl', 'fr', 'bl', 'br'];

function horseScale(view) {
  return view._currentModel.group.scale.x * view.horseBase.scale.x;
}

export function cutHorseHead(cut, applied, ctx) {
  const horse = cut.view.horseBase;
  const taken = horse && takeHead(horse, applied, ctx.dry);
  if (!taken) return null;
  return {
    content: taken.content,
    scale: horseScale(cut.view),
    from: { along: 0.8, side: ctx.fallX * 0.5 },
    to: { along: 1.15 + cut.r2 * 0.3, side: ctx.fallX * (0.7 + cut.r1 * 0.5) },
    rot: new THREE.Euler(0.2, (cut.r3 - 0.5) * 2, cut.side * (1.2 + cut.r1 * 0.3), 'YXZ')
  };
}

export function cutHorseLeg(cut, applied, ctx) {
  const horse = cut.view.horseBase;
  const legs = horse && horse.userData.horseLegs;
  const pivot = legs && legs[LEG_KEYS[Math.min(3, (cut.r3 * 4) | 0)]];
  if (!pivot) return null;

  const content = mirror(pivot, applied.links);
  // The death pose folds the pivot; the severed leg lies straight.
  content.rotation.set(0, 0, 0);
  content.scale.set(1, 1, 1);
  content.add(makeCap(0.046, ctx.dry));
  hide(applied, pivot);
  const hip = pivot.position;
  addStump(applied, horse, 0.055, hip.x, hip.y - 0.005, hip.z, 0, ctx.dry);

  const scale = horseScale(cut.view);
  return {
    content, scale,
    from: { along: hip.z * scale, side: 0 },
    to: { along: hip.z * scale + (cut.r2 - 0.5) * 0.4, side: -ctx.fallX * (0.65 + cut.r1 * 0.35) },
    rot: new THREE.Euler(Math.PI / 2, (cut.r3 - 0.5) * 2.4, 0, 'YXZ')
  };
}
