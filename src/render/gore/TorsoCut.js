// Torso cut: a soldier on foot is cut through the waist. The legs and hips stay
// with the corpse; everything above (chest, head, helmet, held weapon, shield)
// becomes the severed piece.
//
// Works on any body without per-race markers: meshes below the cut line stay,
// meshes above it leave whole, and meshes that straddle it (trunk, cloth, merged
// skin) are sliced along the plane (PlaneSlice.js). The leg meshes are never
// touched: they are animated rigs, and the line is placed just above them.
import * as THREE from 'three';
import { makeCap, mirror, hide, attach } from './GoreParts.js';
import { sliceAtY } from './PlaneSlice.js';

const FALLBACK_CUT_Y = 0.56;
const ABOVE_HIPS = 0.06;

function riderScale(view) {
  return view._currentModel.group.scale.x * view.rider.scale.x;
}

// Body-space height of the top of the legs, so the line clears them.
function cutHeight(body, inv) {
  const legs = [body.userData.staticLegsMesh, body.userData.legLeftPivot, body.userData.legRightPivot]
    .filter(Boolean);
  if (legs.length === 0) return FALLBACK_CUT_Y;
  let top = -Infinity;
  for (const node of legs) {
    const box = new THREE.Box3().setFromObject(node);
    if (box.isEmpty()) continue;
    top = Math.max(top, box.applyMatrix4(inv).max.y);
  }
  return Number.isFinite(top) ? top + ABOVE_HIPS : FALLBACK_CUT_Y;
}

function visibleChain(node, body) {
  for (let o = node; o && o !== body; o = o.parent) if (!o.visible) return false;
  return true;
}

// The direct child of `body` that holds `node`, or null.
function topChild(node, body) {
  let o = node;
  while (o && o.parent !== body) o = o.parent;
  return o || null;
}

function link(applied, src, dst) {
  dst.castShadow = false;
  applied.links.push([src, dst]);
}

export function cutTorso(cut, applied, ctx) {
  const view = cut.view;
  const body = applied.body;
  body.updateMatrixWorld(true);
  const inv = body.matrixWorld.clone().invert();
  const cutY = cutHeight(body, inv);

  // Subtrees that never get sliced or moved with the torso mesh by mesh.
  const legRoots = new Set([body.userData.staticLegsMesh, body.userData.legLeftPivot,
    body.userData.legRightPivot].filter(Boolean));
  const weaponRoot = view.weapon && !view.weaponDropped ? topChild(view.weapon, body) : null;
  const skip = new Set([...legRoots, view.offhandArm, weaponRoot].filter(Boolean));

  const content = new THREE.Group();
  const ring = { minX: Infinity, maxX: -Infinity, minZ: Infinity, maxZ: -Infinity };
  let sliced = 0;
  const meshes = [];
  const walk = (node) => {
    if (skip.has(node) || !visibleChain(node, body)) return;
    if (node.isMesh && node.geometry && node.geometry.attributes.position) meshes.push(node);
    for (const child of node.children) walk(child);
  };
  for (const child of body.children) walk(child);

  const _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _s = new THREE.Vector3();
  for (const mesh of meshes) {
    const geometry = mesh.geometry;
    // Animated cloth keeps its place: slicing a frozen copy would look wrong.
    if (geometry.attributes.position.usage !== THREE.StaticDrawUsage) continue;
    if (!geometry.boundingBox) geometry.computeBoundingBox();
    const rel = inv.clone().multiply(mesh.matrixWorld);
    const box = geometry.boundingBox.clone().applyMatrix4(rel);
    if (box.max.y <= cutY) continue;

    if (box.min.y >= cutY) {
      const whole = new THREE.Mesh(geometry, mesh.material);
      rel.decompose(_p, _q, _s);
      whole.position.copy(_p); whole.quaternion.copy(_q); whole.scale.copy(_s);
      link(applied, mesh, whole);
      content.add(whole);
      hide(applied, mesh);
      continue;
    }

    const parts = sliceAtY(geometry, rel, cutY);
    if (parts.below) {
      const lower = new THREE.Mesh(parts.below, mesh.material);
      link(applied, mesh, lower);
      attach(applied, body, lower);
    }
    if (parts.above) {
      const upper = new THREE.Mesh(parts.above, mesh.material);
      link(applied, mesh, upper);
      content.add(upper);
    }
    ring.minX = Math.min(ring.minX, parts.ring.minX); ring.maxX = Math.max(ring.maxX, parts.ring.maxX);
    ring.minZ = Math.min(ring.minZ, parts.ring.minZ); ring.maxZ = Math.max(ring.maxZ, parts.ring.maxZ);
    hide(applied, mesh);
    sliced++;
  }
  if (sliced === 0 || !Number.isFinite(ring.minX)) {
    // Nothing crosses the line (a far body of boxes): put everything back.
    for (const node of applied.hidden) node.visible = true;
    for (const node of applied.added) node.removeFromParent();
    applied.hidden.length = 0; applied.added.length = 0; applied.links.length = 0;
    return null;
  }

  // Wound caps on both sides, as wide as the cut line.
  const cx = (ring.minX + ring.maxX) / 2, cz = (ring.minZ + ring.maxZ) / 2;
  const rx = Math.max(0.04, (ring.maxX - ring.minX) / 2 * 0.9);
  const rz = Math.max(0.04, (ring.maxZ - ring.minZ) / 2 * 0.9);
  for (const host of [body, content]) {
    const cap = makeCap(1, ctx.dry);
    cap.scale.x = rx; cap.scale.z = rz; cap.scale.y = Math.min(rx, rz) * 0.18 / 0.3;
    cap.position.set(cx, cutY, cz);
    if (host === body) attach(applied, body, cap); else content.add(cap);
  }

  // What he was holding goes with the top half.
  if (weaponRoot) {
    content.add(mirror(weaponRoot, applied.links));
    view.weaponSevered = true;
    view.weapon.visible = false;
    applied.weapon = true;
  }
  if (view.shield && view.shield.visible) {
    content.add(mirror(view.shield, applied.links));
    hide(applied, view.shield);
  }

  const scale = riderScale(view);
  const reach = cutY * scale;
  return {
    content, scale,
    from: { along: reach * 0.9, side: 0 },
    to: {
      along: reach + (0.4 + cut.r2 * 0.25) * scale,
      side: cut.side * (0.2 + cut.r1 * 0.35) * Math.max(0.7, scale)
    },
    // Lying on its side, pointing off the corpse.
    rot: new THREE.Euler(Math.PI / 2, (cut.r3 - 0.5) * 2.4, 0, 'YXZ')
  };
}
