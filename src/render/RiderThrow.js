// A killed rider usually comes off the saddle and lands clear of the mount.
// Render only. The rider stays a child of the soldier's group (which rolls over
// with the mount), so each frame its wanted world pose is converted into that
// group's space.
import * as THREE from 'three';
import { ActiveTerrain } from '../session/ActiveTerrain.js';
import { applyBipedFall } from './CorpseGroundFit.js';
import { chargobDeathSeed } from './ChargobDeathMotion.js';

const THROW_CHANCE = 0.9;
const THROW_HEIGHT = 0.45;     // top of the arc, above a straight line
const MIN_DISTANCE = 1.15;     // from the mount's middle
const EXTRA_DISTANCE = 0.55;
const _UP = new THREE.Vector3(0, 1, 0);

const _lying = new THREE.Object3D();
const _parent = new THREE.Matrix4();
const _inner = new THREE.Matrix4();
const _pos = new THREE.Vector3();
const _from = new THREE.Vector3();
const _scale = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _yawQuat = new THREE.Quaternion();
const _parentQuat = new THREE.Quaternion();

function roll(h, shift) {
  return ((h >>> shift) & 1023) / 1024;
}

// Horses and hobgoblin beasts only; a chargob and its rider go down together.
export function riderIsThrown(view) {
  const s = view.soldier;
  const mountType = s.unitTypeDef.mountType;
  if (!view.horseBase || s.bodyVariant === 'riderlessBeast') return false;
  if (mountType && mountType !== 'beast') return false;
  if (view.mountFled || s.hideMount === true) return false;
  return roll(chargobDeathSeed(s.id * 31 + 7), 0) < THROW_CHANCE;
}

// Where the thrown rider ends up: { x, z, yaw } (yaw: the way the body lies,
// head first). `side` is the flank the mount falls on; the rider goes over
// the mount's back, away from its legs.
export function riderLanding(soldier, side) {
  const h = chargobDeathSeed(soldier.id * 31 + 7);
  const f = soldier.facing;
  const outX = -side * Math.cos(f), outZ = side * Math.sin(f);
  const out = MIN_DISTANCE + roll(h, 10) * EXTRA_DISTANCE;
  const along = (roll(h, 20) - 0.4) * 0.9;
  return {
    x: soldier.pos.x + outX * out + Math.sin(f) * along,
    z: soldier.pos.z + outZ * out + Math.cos(f) * along,
    yaw: Math.atan2(outX, outZ) + (roll(h, 5) - 0.5) * 2.2
  };
}

// Poses the rider of a dying mount. Call after the group has its death pose.
export function applyThrownRider(view, side) {
  const s = view.soldier;
  const t = view.deathProgress;
  const rider = view.rider;
  const model = view._currentModel.group;
  const land = riderLanding(s, side);

  // The pose of a man on foot, fallen at the landing spot.
  const flat = { id: s.id, facing: s.facing, bodyVariant: s.bodyVariant, pos: land };
  _lying.position.set(land.x, ActiveTerrain.heightAt(land.x, land.z), land.z);
  applyBipedFall(_lying, flat, 1, 0, land.yaw);
  _lying.quaternion.multiply(_yawQuat.setFromAxisAngle(_UP, s.facing));

  // From the saddle to there.
  const saddle = (view.horseBase.userData.riderMountHeight ?? 0) * model.scale.y;
  _from.set(s.pos.x, ActiveTerrain.heightAt(s.pos.x, s.pos.z) + saddle, s.pos.z);
  _pos.lerpVectors(_from, _lying.position, t);
  _pos.y += Math.sin(Math.PI * t) * THROW_HEIGHT;
  _quat.setFromAxisAngle(_UP, s.facing).slerp(_lying.quaternion, t);

  const group = view.group;
  _parent.compose(group.position, group.quaternion, group.scale);
  _inner.compose(model.position, model.quaternion, model.scale);
  _parent.multiply(_inner);
  rider.position.copy(_pos).applyMatrix4(_parent.clone().invert());
  _parent.decompose(_from, _parentQuat, _scale);
  rider.quaternion.copy(_parentQuat.invert()).multiply(_quat);

  straightenLegs(view, t);
}

// Out of the riding straddle.
function straightenLegs(view, t) {
  const keep = 1 - t;
  const pivots = [[view._legLeftPivot, view._legBaseX], [view._legRightPivot, view._legBaseXRight]];
  for (const [pivot, baseX] of pivots) {
    if (!pivot) continue;
    pivot.rotation.x *= keep;
    pivot.rotation.z *= keep;
    pivot.position.x += (baseX - pivot.position.x) * t;
    pivot.position.z += (view._legBaseZ - pivot.position.z) * t;
  }
  for (const knee of [view._legLeftKnee, view._legRightKnee]) {
    if (!knee) continue;
    knee.rotation.x *= keep;
    knee.rotation.z *= keep;
  }
}
