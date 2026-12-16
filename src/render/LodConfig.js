// ===== src/render/LodConfig.js =====
// Level-of-detail tier definitions and distance thresholds.
//
// Five tiers, ordered by detail level. Tier 0 is the close-up tier (faceted
// blocky heads with faces, a bone-by-bone skeleton, a guarded sword, and the
// surcoat look LOD 1000 also uses), tier 1
// is the standard detailed model, tier 4 is an abstracted silhouette.
// SoldierMeshFactory picks the actual mesh builder by tier (a family with no
// tier-0 builder uses its tier-1 one); SoldierView decides which tier a
// soldier should be in based on its distance from the camera and the user's
// settings.
//
// Tier 0 is a number, so never test a tier for truthiness (`if (tier)`).
//
// Consumed by:
//   - SoldierView._maybeUpdateLod  (per-frame tier decision)
//   - SoldierMeshFactory.pick      (builder routing)
//   - GraphicsMode.tierForDistance (the resolver)
//   - SettingsPanel                (tier names in the dropdowns)
//
// Pure data + two pure resolvers. No scene, no THREE, no sim import.

export const LodTier = Object.freeze({
  CLOSEUP:  0,
  DETAILED: 1,
  MEDIUM:   2,
  SIMPLE:   3,
  ULTRA:    4,
  // Experimental tier. Not a step on the distance ladder: it is picked only by
  // choosing it as Model Detail (Experimental features gate), and then every
  // soldier uses it at every distance. New models under test go in the
  // `t1000` slot of SoldierMeshFactory's pick(); a family with no such slot
  // builds its tier-1 model. Code that indexes arrays or compares by tier
  // must use baseTierOf() first.
  EXPERIMENTAL: 1000
});

export const EXPERIMENTAL_TIER = LodTier.EXPERIMENTAL;

// The ladder tier that stands in for `tier` where only 0-4 make sense
// (array lookups, "is it far" checks, builders with no experimental slot).
export function baseTierOf(tier) {
  return tier === EXPERIMENTAL_TIER ? LodTier.DETAILED : tier;
}

// Display names for the settings panel. Keyed by tier number so a
// <select> can render them in order. Must stay in sync with LodTier.
export const LOD_TIER_NAMES = Object.freeze({
  0: 'Close-up',
  1: 'Detailed',
  2: 'Reduced Details',
  3: 'Simplified',
  4: 'Abstracted',
  1000: 'Experimental'
});

// Distance thresholds, in world units, measured on the XZ plane.
//
// XZ-plane distance, NOT 3D, is the metric on purpose: the camera sits at
// a pitch above the field, so a 3D measurement varies with the camera's
// pitch and the same battlefield would change tier when the player tilted
// the view. XZ distance tracks "how far away on the ground".
//
// LOD_DISTANCE[n] is the far edge of tier n. Tier 0 ends at 14 units: that is
// roughly the zoomed-in battle camera, where a head is a few pixels wide.
export const LOD_DISTANCE = Object.freeze({
  0: 14,
  1: 25,
  2: 55,
  3: 100
});

// Width of the hysteresis band, in world units, applied to each threshold
// when deciding whether to LEAVE a tier. Entering a more detailed tier
// still uses the raw threshold; leaving it uses threshold + margin (for
// the coarse side) or threshold - margin (for the fine side).
//
// This is what stops a soldier marching along a threshold from
// oscillating between two tiers every few frames. Without it, a soldier
// straddling the tier-1 line would rebuild its whole model repeatedly
// as its distance jittered by fractions of a unit.
const HYSTERESIS_MARGIN = 4;

// Chooses the LOD tier for a soldier at the given XZ distance from the
// camera, given the user's chosen tier range.
//
//   maxDetail (lower number): most detailed tier allowed.
//   minDetail (higher number): most simplified tier allowed.
//
// When the distance-derived tier is more detailed than maxDetail, the
// return is maxDetail; when more simplified than minDetail, the return is
// minDetail. This is what lets the player say "never show me tier 1"
// (maxDetail = 2) or "never drop to tier 4" (minDetail = 3) without
// disallowing the intermediate tiers.
export function tierForDistance(rawDistanceXZ, maxDetail, minDetail, distanceScale = 1) {
  // distanceScale < 1 shrinks every detail zone (less detail, faster);
  // 1 is the authored thresholds.
  if (maxDetail === EXPERIMENTAL_TIER) return EXPERIMENTAL_TIER;
  const distanceXZ = rawDistanceXZ / distanceScale;
  let tier;
  if (distanceXZ <= LOD_DISTANCE[0]) tier = 0;
  else if (distanceXZ <= LOD_DISTANCE[1]) tier = 1;
  else if (distanceXZ <= LOD_DISTANCE[2]) tier = 2;
  else if (distanceXZ <= LOD_DISTANCE[3]) tier = 3;
  else tier = 4;

  if (tier < maxDetail) tier = maxDetail;
  if (tier > minDetail) tier = minDetail;
  return tier;
}

// Same as tierForDistance, but with hysteresis against a KNOWN current
// tier. This is the resolver SoldierView uses per frame: it needs a
// different answer for "just entered 25 units" than for "already at tier
// 1 and now at 26 units" or the model would rebuild every frame a soldier
// straddled the boundary.
//
// Entering a more detailed tier requires crossing the raw threshold;
// leaving a tier requires crossing the threshold plus HYSTERESIS_MARGIN
// in the coarse direction. The result is a dead band of width
// 2 * HYSTERESIS_MARGIN centred on each threshold.
export function tierForDistanceWithHysteresis(
  rawDistanceXZ, currentTier, maxDetail, minDetail, distanceScale = 1
) {
  if (maxDetail === EXPERIMENTAL_TIER) return EXPERIMENTAL_TIER;
  const distanceXZ = rawDistanceXZ / distanceScale;
  const M = HYSTERESIS_MARGIN;
  let tier;

  // Per-tier decision: only the two transitions touching this tier's own
  // band are evaluated; everything else keeps the current tier.
  if (currentTier === 0) {
    tier = distanceXZ > LOD_DISTANCE[0] + M ? 1 : 0;
  } else if (currentTier === 1) {
    if (distanceXZ < LOD_DISTANCE[0] - M) tier = 0;
    else if (distanceXZ > LOD_DISTANCE[1] + M) tier = 2;
    else tier = 1;
  } else if (currentTier === 2) {
    if (distanceXZ < LOD_DISTANCE[1] - M) tier = 1;
    else if (distanceXZ > LOD_DISTANCE[2] + M) tier = 3;
    else tier = 2;
  } else if (currentTier === 3) {
    if (distanceXZ < LOD_DISTANCE[2] - M) tier = 2;
    else if (distanceXZ > LOD_DISTANCE[3] + M) tier = 4;
    else tier = 3;
  } else if (currentTier === 4) {
    tier = distanceXZ < LOD_DISTANCE[3] - M ? 3 : 4;
  } else {
    // Defensive: unknown current tier falls back to the stateless
    // resolver so a corrupted save or a new tier added later still lands
    // somewhere sane.
    return tierForDistance(rawDistanceXZ, maxDetail, minDetail, distanceScale);
  }

  if (tier < maxDetail) tier = maxDetail;
  if (tier > minDetail) tier = minDetail;
  return tier;
}