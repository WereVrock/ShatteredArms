// ===== src/render/ExtraTints.js =====
// HP / thrall tinting for the extra parts of a body (trousers, belt, armor,
// cloth, goblin clothing). Every mesh whose material carries
// userData.tintGroup (see HumanLook.templateMaterial) is grouped by template
// material when the model is built; the sync step then swaps each group to a
// shared, quantised tinted material, exactly like the torso. Nothing here
// allocates per frame.
//
// initExtraTints also gives the baked walk-pose leg mesh the body's
// userData.legMaterial (trousers), so legs are no longer team coloured.
//
// SoldierView calls initExtraTints once per model build and syncExtraTints
// once per synced frame; syncExtraTints does nothing unless the quantised HP
// level or the thrall flag changed.
import * as THREE from 'three';
import { getTintedMaterial, quantizeTint } from './TintedMaterialCache.js';

// Same values as SoldierView's thrall tint.
const THRALL_TINT_COLOR = new THREE.Color(0x8a0e0e);
const THRALL_TINT_BLEND = 0.78;

export function initExtraTints(view) {
  const body = view.body;
  view._extraTints = [];
  // Force the next sync to re-apply on the freshly built model.
  view._extraLevel = -1;
  view._extraThrall = false;
  if (!body) return;

  const legMat = body.userData.legMaterial;
  const legsMesh = body.userData.staticLegsMesh;
  if (legMat && legsMesh) legsMesh.material = legMat;

  const byMaterial = new Map();
  body.traverse((o) => {
    if (!o.isMesh) return;
    const m = o.material;
    if (!m || !m.userData || !m.userData.tintGroup) return;
    let group = byMaterial.get(m);
    if (!group) {
      group = {
        template: m,
        base: m.color.clone(),
        thrallBase: m.color.clone().lerp(THRALL_TINT_COLOR, THRALL_TINT_BLEND),
        meshes: []
      };
      byMaterial.set(m, group);
      view._extraTints.push(group);
    }
    group.meshes.push(o);
  });
}

export function applyExtraTints(view, level, thrall) {
  const groups = view._extraTints;
  if (!groups) return;
  for (let i = 0; i < groups.length; i++) {
    const g = groups[i];
    const mat = getTintedMaterial(g.template, thrall ? g.thrallBase : g.base, level);
    const meshes = g.meshes;
    for (let k = 0; k < meshes.length; k++) meshes[k].material = mat;
  }
}

// Per-frame entry point. Computes the same quantised level SoldierView's
// torso tint uses and re-applies only when it (or the thrall flag) changed.
export function syncExtraTints(view, s, hpRatio, deathDim) {
  const groups = view._extraTints;
  if (!groups || groups.length === 0) return;
  const thrall = !!(s.isThrall && !s.isRiderlessMount);
  const level = quantizeTint((0.4 + 0.6 * hpRatio) * deathDim);
  if (level === view._extraLevel && thrall === view._extraThrall) return;
  view._extraLevel = level;
  view._extraThrall = thrall;
  applyExtraTints(view, level, thrall);
}