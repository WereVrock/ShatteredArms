// Shared building blocks for cuts: wound caps, tint-following clones, and the
// bookkeeping that lets a cut be undone.
import * as THREE from 'three';

const FLESH_RED = 0x5c0707;
const BONE = 0xc9b79c;

let _capGeo = null, _coreGeo = null, _capMat = null, _coreMat = null;

// A flat wound: dark red disc with a pale bone end in the middle, facing along Y.
// `dry` (skeletons) has no wound at all.
export function makeCap(radius, dry = false) {
  const cap = new THREE.Group();
  if (dry) return cap;
  if (!_capGeo) {
    _capGeo = new THREE.CylinderGeometry(1, 1, 0.3, 10);
    _coreGeo = new THREE.CylinderGeometry(0.32, 0.32, 0.42, 6);
    _capMat = new THREE.MeshLambertMaterial({ color: FLESH_RED });
    _coreMat = new THREE.MeshLambertMaterial({ color: BONE });
  }
  const flesh = new THREE.Mesh(_capGeo, _capMat);
  const core = new THREE.Mesh(_coreGeo, _coreMat);
  flesh.castShadow = core.castShadow = false;
  cap.add(flesh, core);
  cap.scale.set(radius, radius * 0.18 / 0.3, radius);
  return cap;
}

// Every mesh under `node`, in traversal order.
function meshesOf(node, out = []) {
  node.traverse((o) => { if (o.isMesh) out.push(o); });
  return out;
}

// Deep clone whose materials keep following the originals (HP / death tint).
// `materialSource` overrides the source material for every mesh (leg pivots
// carry the untinted template; the baked leg mesh holds the tinted one).
export function mirror(source, links, materialSource = null) {
  const clone = source.clone(true);
  const from = meshesOf(source);
  meshesOf(clone).forEach((mesh, i) => {
    const src = materialSource || from[i];
    mesh.material = src.material;
    mesh.castShadow = false;
    mesh.visible = true;
    links.push([src, mesh]);
  });
  clone.visible = true;
  return clone;
}

export function hide(applied, node) {
  node.visible = false;
  applied.hidden.push(node);
}

export function attach(applied, parent, node) {
  parent.add(node);
  applied.added.push(node);
}

export function addStump(applied, parent, radius, x, y, z, tilt = 0, dry = false) {
  const cap = makeCap(radius, dry);
  cap.position.set(x, y, z);
  cap.rotation.x = tilt;
  attach(applied, parent, cap);
}
