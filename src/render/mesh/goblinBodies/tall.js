// ===== src/render/mesh/goblinBodies/tall.js =====
// The stock goblin: slender, long-legged, a mild forward slouch. These are
// the numbers every goblin used before builds existed, so this is the
// compatibility baseline — changing them changes the whole game's goblins.
//
// FIELD GUIDE (every file in this folder uses the same record)
//   weight        how many goblins of a pack get this build (see index.js)
//   cachePrefix   namespace for this build's cached geometries. The stock
//                 build keeps the bare 'goblin' prefix, so it still shares
//                 its thigh and shin with the elite builder.
//   hipY          hip height; MUST equal thighLength + shinLength, otherwise
//                 the feet leave the ground
//   hipSpacing    distance of each leg from the centre line
//   legRadius     leg thickness
//   waistAboveHip / lowerTopAboveHip / torsoTopAboveHip
//                 heights measured from the hip line, so a build with a lower
//                 hip keeps its proportions instead of sinking into its legs.
//                 waistAboveHip < lowerTopAboveHip, and lowerTopAboveHip must
//                 stay above 0.14: the lower-torso lathe puts its belly ring
//                 at hipY + 0.18 and only then closes at hipY +
//                 lowerTopAboveHip.
//   slouch        bend at the waist, radians
//   torsoScale    width of both torso lathes (1 = stock)
//   humpRadius    the hunch on the upper back
//   waistRadius   the waist the rags wrap around; keep it equal to the lower
//                 lathe's radius at waistY or the cloth sinks into the body
//   loincloth*    length / arc / flare multipliers for GoblinRags
//
// The head position is NOT listed here on purpose: GoblinBodyBuilder derives
// it from the slouch and the torso top, so a build cannot tear its own head
// off the shoulders.
export const TALL_BUILD = {
  weight: 34,
  cachePrefix: 'goblin',
  hipY: 0.21,
  hipSpacing: 0.06,
  legRadius: 0.022,
  thighLength: 0.105,
  shinLength: 0.105,
  waistAboveHip: 0.19,
  lowerTopAboveHip: 0.21,
  torsoTopAboveHip: 0.45,
  slouch: 0.40,
  torsoScale: 1.00,
  humpRadius: 0.055,
  waistRadius: 0.093,
  loinclothLength: 2.4,
  loinclothArc: 1.40,
  loinclothFlare: 1.50
};