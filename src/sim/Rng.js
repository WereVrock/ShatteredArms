// Optional seeded randomness. Unseeded, both streams are plain Math.random,
// so the normal game is unchanged. Headless replay runs call seedRng(seed) so
// a match can be reproduced. The AI has its own stream, so an AI change does
// not shift the sim's dice and A/B results stay comparable.
//
// A seeded run was found to still diverge between repeats ("same seed: blue
// 836, then null 1200") even with no stray Math.random left in sim/ or ai/.
// The missing piece was never in this file: Soldier.js hands out ids from a
// module-level counter that is never reset between runs, and a good dozen
// sim systems (MovementSystem, RouterSteering, SlotSteering,
// SoldierPathFollower, WaterDetour, FacingSystem, ChargobFile, ...) stagger
// per-soldier work with `(tick + soldier.id) % N`-style checks. Two runs in
// the same page session hand out different absolute ids, which shifts every
// one of those stagger patterns and cascades into a different battle, with
// the RNG streams themselves fully deterministic throughout. Fixed by
// HeadlessRunner.runScenario calling Soldier.js's resetSoldierIdCounter()
// alongside seedRng() whenever options.seed is passed — see there.
function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

let simStream = Math.random;
let aiStream = Math.random;

export function rand() { return simStream(); }
export function aiRand() { return aiStream(); }

export function seedRng(seed) {
  simStream = mulberry32(seed >>> 0);
  aiStream = mulberry32((seed ^ 0x9E3779B9) >>> 0);
}

export function unseedRng() {
  simStream = Math.random;
  aiStream = Math.random;
}
