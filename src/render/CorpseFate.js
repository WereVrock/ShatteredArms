// What becomes of a corpse (render only; the matching collision is
// sim/CorpseRules.js + ChargobBody.isBody).
//   "Permanent corpses" off: the corpse fades out over FADE_SECONDS after it
//     finished falling (view._fadeLevel, read by SoldierInstancer).
//   on: corpses stay; a dead Orc Chargob Rider turns into a grey stone lump the
//     size of the beast's collision body.
import * as THREE from 'three';
import { GraphicsMode } from './GraphicsMode.js';
import { ChargobBody } from '../sim/ChargobBody.js';
import { ActiveTerrain } from '../session/ActiveTerrain.js';

const FADE_SECONDS = 1;
const FADE_STEPS = 8;

let _stoneGeo = null;
let _stoneMat = null;

function stoneGeometry() {
  if (_stoneGeo) return _stoneGeo;
  const g = new THREE.IcosahedronGeometry(1, 1);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const h = Math.sin(x * 12.9898 + y * 78.233 + z * 37.719) * 43758.5453;
    const k = 1 + ((h - Math.floor(h)) - 0.5) * 0.24;
    p.setXYZ(i, x * k, y * k, z * k);
  }
  g.computeVertexNormals();
  _stoneGeo = g;
  return g;
}

function buildStone() {
  if (!_stoneMat) {
    _stoneMat = new THREE.MeshStandardMaterial({ color: 0x77746e, roughness: 1, flatShading: true });
  }
  const stone = new THREE.Group();
  const fake = { pos: { x: 0, z: 0 }, facing: 0, unitTypeDef: { chargobBeast: true } };
  const c = { x: 0, z: 0, r: 0 };
  for (let i = 0; i < ChargobBody.count(fake); i++) {
    ChargobBody.circle(fake, i, 0.5, c, ChargobBody.CORPSE_GROW);
    const m = new THREE.Mesh(stoneGeometry(), _stoneMat);
    m.scale.set(c.r, c.r * 0.9, c.r);
    m.position.set(c.x, c.r * 0.55, c.z);
    m.rotation.y = i * 1.3;
    m.castShadow = true;
    m.receiveShadow = true;
    stone.add(m);
  }
  return stone;
}

// True while a dead soldier still needs per-frame work (fading).
export function corpseFadeActive(view) {
  const s = view.soldier;
  if (s.state !== 'dead') return false;
  if (GraphicsMode.permanentCorpses) {
    return (view._corpseT || 0) > 0 || view._fadeLevel < 1 ||
      (s.unitTypeDef.id === 'orcBeastRider' && !view._stone);
  }
  return (view._corpseT || 0) < FADE_SECONDS || view._stone?.visible === true;
}

// Call at the end of SoldierView.sync, after every pose has been written.
export function applyCorpseFate(view, dt) {
  const s = view.soldier;
  if (s.state !== 'dead' || view.deathProgress < 1) return;
  const group = view.group;

  if (!GraphicsMode.permanentCorpses) {
    view._corpseT = (view._corpseT || 0) + dt;
    const k = Math.max(0, 1 - view._corpseT / FADE_SECONDS);
    // Quantized so the instancer needs only a few translucent buckets.
    view._fadeLevel = Math.round(k * FADE_STEPS) / FADE_STEPS;
    if (view._fadeLevel <= 0) group.visible = false;
    if (view._stone) {
      view._stone.visible = false;
      view._currentModel.group.visible = true;
    }
    return;
  }

  // Back on (also after a fade): solid and visible again.
  view._corpseT = 0;
  view._fadeLevel = 1;
  group.visible = true;
  if (s.unitTypeDef.id !== 'orcBeastRider' || !view._currentModel) return;

  if (!view._stone) {
    view._stone = buildStone();
    group.add(view._stone);
  }
  view._stone.visible = true;
  view._currentModel.group.visible = false;
  group.rotation.set(0, s.facing, 0);
  group.position.set(s.pos.x, ActiveTerrain.heightAt(s.pos.x, s.pos.z), s.pos.z);
}
