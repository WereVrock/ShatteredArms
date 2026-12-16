// ===== src/render/mesh/LookRoll.js =====
// One seed, independent deterministic picks: roll(n) returns 0..n-1. Used by
// the race body builders so the same soldier seed gives the same look at every
// LOD tier (see RaceBodies.js / OrcBodyBuilder.js).
export function rollFrom(seed) {
  let h = ((seed === undefined || seed === null)
    ? Math.floor(Math.random() * 0x7fffffff)
    : seed | 0) >>> 0;
  h = Math.imul(h ^ 0x9e3779b9, 2654435761) >>> 0;
  return (n) => {
    h = Math.imul(h ^ (h >>> 15), 2246822519) >>> 0;
    h = Math.imul(h ^ (h >>> 13), 3266489917) >>> 0;
    h = (h ^ (h >>> 16)) >>> 0;
    return h % n;
  };
}
