// Foot skeletons do not topple when they die: the bones give way and the body
// sinks into a low heap where it stood. Render only. Used by SoldierView for
// every dead skeleton on foot (normal and Animated alike).
export const CRUMBLE_DURATION = 0.9;

// True for a dead-body look that crumbles instead of toppling.
export function crumbles(soldier, hasMount) {
  return soldier.bodyVariant === 'skeleton' && !hasMount;
}

// Squashes the body toward the ground. `progress` runs 0..1 over
// CRUMBLE_DURATION. The body pivot is at the feet, so scaling stays grounded.
export function applySkeletonCrumble(body, progress, seed = 0) {
  const e = 1 - (1 - progress) * (1 - progress);
  const wobble = Math.sin(progress * 22 + seed) * 0.05 * (1 - progress);
  // The bones fly off (BoneBurst.js): what is left sinks into a small heap.
  body.scale.set(1 - 0.45 * e + wobble, 1 - 0.9 * e, 1 - 0.45 * e - wobble);
}

export function resetSkeletonCrumble(body) {
  body.scale.set(1, 1, 1);
}
