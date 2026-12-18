// Cuts on a soldier's own body: head, leg (on foot only), weapon hand.
//
// Each cut changes the model and returns where the severed piece goes, in the
// corpse's own frame: `along` metres the way it fell (a rider: forward), `side`
// metres to the right of that.
import * as THREE from 'three';
import { makeCap, mirror, hide, attach, addStump } from './GoreParts.js';
import { takeHead } from './HeadCut.js';

let _fistGeo = null;

function riderScale(view) {
  return view._currentModel.group.scale.x * view.rider.scale.x;
}

export function cutHead(cut, applied, ctx) {
  const taken = takeHead(applied.body, applied, ctx.dry);
  if (!taken) return null;
  const { content, neck } = taken;
  const place = ctx.mounted
    ? {
      from: { along: 0, side: ctx.fallX * 1.0 },
      to: { along: (cut.r2 - 0.5) * 0.8, side: ctx.fallX * (1.35 + cut.r1 * 0.4) }
    }
    : {
      // Rolls on past the neck end of the body.
      from: { along: neck.y * 0.9, side: 0 },
      to: { along: neck.y + 0.22 + cut.r2 * 0.35, side: (cut.r1 - 0.5) * 0.8 }
    };
  return {
    content, scale: riderScale(cut.view), ...place,
    // On its side or back, never neatly upright.
    rot: new THREE.Euler(-0.5 - cut.r2 * 1.1, cut.r3 * Math.PI * 2, cut.side * (0.5 + cut.r1))
  };
}

export function cutLeg(cut, applied, ctx) {
  const body = applied.body;
  const baked = body.userData.staticLegsMesh;
  const left = body.userData.legLeftPivot;
  const right = body.userData.legRightPivot;
  if (!baked || !left || !right) return null;
  const lost = cut.side < 0 ? left : right;
  const kept = cut.side < 0 ? right : left;

  // The two legs are one baked mesh: swap it for the remaining leg alone.
  hide(applied, baked);
  attach(applied, body, mirror(kept, applied.links, baked));

  let radius = 0.03;
  lost.traverse((o) => {
    if (!o.isMesh) return;
    if (o.geometry.parameters) { radius = o.geometry.parameters.radiusTop || radius; return; }
    // Sculpted legs (trolls) have no parameters: take the thigh's width.
    if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
    const box = o.geometry.boundingBox;
    if (box && !box.isEmpty() && o === lost.children[0]) radius = Math.max(0.03, (box.max.x - box.min.x) * 0.4);
  });
  const hip = lost.position;
  addStump(applied, body, radius * 1.5, hip.x, hip.y - 0.005, hip.z, 0, ctx.dry);

  const content = mirror(lost, applied.links, baked);
  content.add(makeCap(radius * 1.15, ctx.dry));

  // Which side of the fallen body this leg ends up on.
  const outward = Math.sign(hip.x * Math.cos(cut.view.soldier.facing - ctx.yaw)) || cut.side;
  return {
    content,
    scale: riderScale(cut.view),
    from: { along: hip.y * 0.9, side: 0 },
    to: { along: cut.r2 * 0.35 - 0.1, side: outward * (0.25 + cut.r1 * 0.3) },
    rot: new THREE.Euler(Math.PI / 2, (cut.r3 - 0.5) * 2.4, 0, 'YXZ')
  };
}

export function cutHand(cut, applied, ctx) {
  const view = cut.view;
  const weapon = view.weapon;
  const body = applied.body;
  if (!weapon || view.weaponDropped) return null;

  const held = mirror(weapon, applied.links);
  held.position.set(0, 0, 0);
  held.rotation.set(0, 0, 0);

  const skin = body.userData.skinMaterial || body.userData.baseMaterial;
  if (!_fistGeo) _fistGeo = new THREE.SphereGeometry(0.05, 7, 5);
  const fist = new THREE.Mesh(_fistGeo, skin);
  fist.castShadow = false;
  const wrist = makeCap(0.036, ctx.dry);
  wrist.position.set(0, 0, -0.05);
  wrist.rotation.x = Math.PI / 2;

  const content = new THREE.Group();
  content.add(held, fist, wrist);
  view.weaponSevered = true;
  weapon.visible = false;
  applied.weapon = true;

  const place = ctx.mounted
    ? {
      from: { along: 0.2, side: ctx.fallX * 0.8 },
      to: { along: 0.3 + cut.r2 * 0.5, side: ctx.fallX * (0.8 + cut.r1 * 0.5) }
    }
    : {
      from: { along: 0.5, side: 0 },
      to: { along: 0.25 + cut.r2 * 0.6, side: cut.side * (0.4 + cut.r1 * 0.3) }
    };
  return {
    content, scale: riderScale(view), ...place,
    rot: new THREE.Euler(0, cut.r3 * Math.PI * 2, 0)
  };
}
