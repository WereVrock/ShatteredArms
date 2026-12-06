// TODO (not used right now): seeding does not work properly yet. Headless
// runs with the same seed still gave different battles (same seed: 'blue 836',
// then 'null 1200'), even though no Math.random call is left in sim/ or ai/
// during a run. Something else carries state or randomness between runs.
// Nothing calls seedRng() at the moment, so rand() / aiRand() are plain
// Math.random and the game is unchanged. Look into it later if a replayable
// battle is ever needed. A/B testing does not need it (use many unseeded games).
// Optional seeded randomness. Unseeded, both streams are plain Math.random,
// so the normal game is unchanged. Headless A/B runs call seedRng(seed) so a
// match can be replayed. The AI has its own stream, so an AI change does not
// shift the sim's dice and A/B results stay comparable.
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
