// ===== AnimatorConfig.js =====
// Tuning for the Animated race (experimental, gated by Settings › Gameplay ›
// Experimental features, see UnitFamilies.animatedEnabled). Every animated
// unit is a skeleton melee unit with Animators (necromancers) at its back.
// Mechanics live in sim/Animators.js; this file only holds the numbers.
//
// Times are in battle seconds. Channel time is measured against the base
// channel: a channel tick advances progress at `1 / durationScale`, where
// durationScale grows from 1 (rested) to channelMaxSeconds / channelSeconds
// (fully tired), so a tired animator needs up to 25 s for one revival.

export const AnimatorConfig = {
  // Skeletons bound to each animator. An animated unit of N skeletons gets
  // ceil(N / skeletonsPerAnimator) animators.
  skeletonsPerAnimator: 3,

  // Channel to revive one fallen skeleton.
  channelSeconds: 15,
  // Channel time when the animator is fully tired.
  // Same as channelSeconds: one skeleton per uninterrupted 15 s, tired or not.
  channelMaxSeconds: 15,

  // Fatigue of an animator, 0 (fresh) .. 1 (spent). Rises while channelling,
  // recovers at rest. Fatigue sets the channel duration above.
  fatigueRisePerSecond: 1 / 30,
  fatigueRecoverPerSecond: 1 / 20,

  // After an abandon the split-off skeletons keep their last action for this
  // long, then every living skeleton of that unit crumbles.
  abandonVanishSeconds: 5,

  // An Animator that was hurt fights back for this long after the last hit.
  provokedSeconds: 8
};
