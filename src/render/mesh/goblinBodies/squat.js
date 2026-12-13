// ===== src/render/mesh/goblinBodies/squat.js =====
// The squat one: shorter, wider and far more bent at the waist than the stock
// build, with the head thrust forward over the feet. Its cache namespace is
// separate, so none of its lathes are shared with the tall build.
export const SQUAT_BUILD = {
  weight: 18,
  cachePrefix: 'goblin.squat',
  hipY: 0.15,
  hipSpacing: 0.078,
  legRadius: 0.032,
  thighLength: 0.075,
  shinLength: 0.075,
  waistAboveHip: 0.17,
  lowerTopAboveHip: 0.19,
  torsoTopAboveHip: 0.38,
  slouch: 0.62,
  torsoScale: 1.25,
  humpRadius: 0.075,
  waistRadius: 0.118,
  loinclothLength: 2.2,
  loinclothArc: 1.40,
  loinclothFlare: 1.60
};