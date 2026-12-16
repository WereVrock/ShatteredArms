// How a corpse lies: which way a man on foot topples, and how much any corpse
// tilts to rest on sloping ground instead of sinking into it. Render only.
import * as THREE from 'three';
import { ActiveTerrain } from '../session/ActiveTerrain.js';
import { chargobDeathSeed } from './ChargobDeathMotion.js';

// A body lies this much above the ground line, so it is not half buried.
const BODY_LIFT = 0.08;
const MAX_ELEVATION = 1.0;       // rad
const HORSE_HALF_LENGTH = 0.55;
const HORSE_LYING_REACH = 0.9;

const _axis = new THREE.Vector3();
const _tumble = new THREE.Quaternion();
const _x = new THREE.Vector3(1, 0, 0);

// World yaw (atan2(dx, dz)) a foot soldier falls toward. Stable per soldier:
// half go over backwards, a quarter forwards, the rest to either side.
export function bipedFallYaw(soldier) {
  const h = chargobDeathSeed(soldier.id);
  const pick = (h & 1023) / 1024;
  const jitter = ((h >>> 10) & 1023) / 1024 - 0.5;
  const base = pick < 0.5 ? Math.PI : pick < 0.75 ? 0 : pick < 0.875 ? Math.PI / 2 : -Math.PI / 2;
  return soldier.facing + base + jitter;
}

function bodyLength(variant = '') {
  if (variant.startsWith('goblin')) return 0.8;
  if (variant.startsWith('troll')) return 2.2;
  if (variant === 'orcBrute') return 1.45;
  return 1.15;
}

// Angle above level at which something lying from (x, z) toward `yaw` rests on
// the highest ground under it.
function elevation(x, z, yaw, length) {
  const base = ActiveTerrain.heightAt(x, z);
  const sin = Math.sin(yaw), cos = Math.cos(yaw);
  let best = -Infinity;
  for (const f of [0.4, 0.7, 1]) {
    const d = length * f;
    best = Math.max(best, Math.atan2(ActiveTerrain.heightAt(x + sin * d, z + cos * d) - base, d));
  }
  return Math.max(-MAX_ELEVATION, Math.min(MAX_ELEVATION, best));
}

// Poses the group of a dead foot soldier. `progress` 0..1 is the fall; `tumble`
// is the extra somersault of a body thrown through the air; `yaw` overrides
// the way it falls.
export function applyBipedFall(group, soldier, progress, tumble, yaw = bipedFallYaw(soldier)) {
  const { x, z } = soldier.pos;
  const angle = (Math.PI / 2 - elevation(x, z, yaw, bodyLength(soldier.bodyVariant))) * progress;
  _axis.set(Math.cos(yaw), 0, -Math.sin(yaw));
  group.quaternion.setFromAxisAngle(_axis, angle);
  if (tumble) group.quaternion.multiply(_tumble.setFromAxisAngle(_x, tumble));
  group.position.y += BODY_LIFT * progress;
}

// Extra pitch and roll for a dead horse (or other mount) on a slope. `side` is
// the flank it falls on, as in sideFallPose.
export function mountSlope(soldier, side, progress) {
  const { x, z } = soldier.pos;
  const f = soldier.facing;
  const sin = Math.sin(f) * HORSE_HALF_LENGTH, cos = Math.cos(f) * HORSE_HALF_LENGTH;
  const rise = ActiveTerrain.heightAt(x + sin, z + cos) - ActiveTerrain.heightAt(x - sin, z - cos);
  // Its back ends up toward local -x * side.
  const across = elevation(x, z, f - side * Math.PI / 2, HORSE_LYING_REACH);
  return {
    pitch: -Math.atan2(rise, HORSE_HALF_LENGTH * 2) * progress,
    roll: -side * across * progress
  };
}
