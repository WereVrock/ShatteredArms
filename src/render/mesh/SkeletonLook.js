// ===== src/render/mesh/SkeletonLook.js =====
// Per-skeleton "look": every skeleton died as someone else, so the bones
// differ - not the clothes (the team sash stays the only cloth).
//   bone     bone shade: ivory, yellowed, grey, old brown, bleached
//   skull    0 round, 1 long (tall, narrow), 2 broad and low
//   jaw      0 shut, 1 hanging open, 2 lost
//   rib      0..1 whole ribcage, 2..6 that rib (index rib-2) snapped off on one side
//   ribSide  which side the snapped rib is on
//   tilt     0 straight, 1 head cocked sideways, 2 head drooping forward
//   teeth    tier 0 only: bit mask of missing upper teeth (5 teeth)
//   crack    tier 0 only: a dark crack across the cranium
//   hunch    0 upright, 1 stooped (the upper body leans forward a little)
//
// DETERMINISM: rollSkeletonLook(seed) is deterministic. APPEND new rolls only.
// Geometry is cached per variant key, colour is per instance (the bone
// material is per instance anyway: SoldierView HP-tints it).

export const SKELETON_BONES = [0xe8e0c8, 0xd8cca4, 0xcdc8bc, 0xc6b08a, 0xf0ebdd];

function hash32(n) {
  n = n >>> 0;
  n ^= n >>> 16;
  n = Math.imul(n, 0x7feb352d);
  n ^= n >>> 15;
  n = Math.imul(n, 0x846ca68b);
  n ^= n >>> 16;
  return n >>> 0;
}

export function rollSkeletonLook(seed) {
  let h = ((seed === undefined || seed === null)
    ? Math.floor(Math.random() * 0x7fffffff)
    : seed | 0) >>> 0;
  h = hash32(h ^ 0x5e1e7a11);
  const roll = (n) => {
    h = hash32(h + 0x9e3779b9);
    return h % n;
  };
  const look = {};
  look.bone = SKELETON_BONES[roll(SKELETON_BONES.length)];
  look.skull = roll(3);
  look.jaw = [0, 0, 0, 1, 1, 2][roll(6)];
  look.rib = roll(7);
  look.ribSide = roll(2) ? 1 : -1;
  look.tilt = [0, 0, 1, 1, 2][roll(5)];
  look.teeth = [0, 0, 0b00010, 0b01000, 0b10001, 0b00101, 0b11010][roll(7)];
  look.crack = roll(3) === 0;
  look.hunch = roll(3) === 0 ? 1 : 0;
  return look;
}

// Skull shape scale (x, y, z) per look.skull.
export const SKULL_SCALE = [[1, 1, 1], [0.92, 1.1, 1.05], [1.08, 0.9, 0.98]];

// Head rotation (x, z) per look.tilt; the ribSide picks the sideways lean.
export function headTilt(look) {
  if (look.tilt === 1) return [0.04, look.ribSide * 0.22];
  if (look.tilt === 2) return [0.3, 0];
  return [0, 0];
}

export function skeletonKey(look) {
  return `${look.skull}.${look.jaw}.${look.rib}.${look.ribSide}.${look.tilt}.${look.hunch}`;
}
