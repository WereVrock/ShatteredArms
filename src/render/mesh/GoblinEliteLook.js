// ===== src/render/mesh/GoblinEliteLook.js =====
// Per-elite "kit" roll: helm style, black/trim colours, shoulder and chest
// gear, collar, tusks and chest bulk. Pure data, no geometry.
//
// DETERMINISM: rollEliteLook(seed) is deterministic and uses its OWN random
// stream (seed XOR a salt), so it never disturbs rollGoblinLook's rolls.
// APPEND new rolls only, so existing elites keep their look.
import { makeRng } from './GoblinLook.js';

// Near-black cloth / iron. All stay "black kit", just not identical.
export const ELITE_SHIRT_COLORS = [
  0x16161a,
  0x1c1a1a,
  0x121418,
  0x1a1712, // brown-black
  0x15191a  // green-black
];

export const ELITE_HELM_COLORS = [
  0x101012,
  0x1a1a1e,
  0x24221f,
  0x2b2c30  // gunmetal
];

// Accent colour for rims, spikes, buckles, straps and plates.
// No blues or reds (team colours).
export const ELITE_TRIM_COLORS = [
  0x8a7440, // dull brass
  0x6a5a4a, // rusty bronze
  0x7c7c76, // worn steel
  0x9a8a62, // old gold
  0x5e5750, // pitted iron
  0xa89c80, // bone
  0x6b4f33  // oiled leather
];

export const ELITE_TUSK_COLOR = 0xc9bf9f;

const ELITE_SEED_SALT = 0x3c6ef372;

const HELM_STYLES = [
  ['horned', 0.28], ['bull', 0.20], ['crest', 0.18],
  ['spiked', 0.18], ['plated', 0.16]
];
const HORN_SIZES = [['short', 0.30], ['normal', 0.45], ['long', 0.25]];
const SHOULDERS = [['none', 0.25], ['pads', 0.40], ['spiked', 0.35]];
const CHESTS = [['none', 0.30], ['bandolier', 0.30], ['plate', 0.40]];
const TUSKS = [['none', 0.40], ['short', 0.35], ['long', 0.25]];

function weighted(rng, table) {
  let total = 0;
  for (const entry of table) total += entry[1];
  let r = rng() * total;
  for (const entry of table) {
    r -= entry[1];
    if (r < 0) return entry[0];
  }
  return table[table.length - 1][0];
}

export function rollEliteLook(seed) {
  const rng = makeRng(
    seed === undefined || seed === null ? undefined : (seed ^ ELITE_SEED_SALT));
  const pick = (arr) => arr[Math.floor(rng() * arr.length) % arr.length];
  const span = (lo, hi) => lo + rng() * (hi - lo);

  const helmStyle = weighted(rng, HELM_STYLES);
  const hornSize = weighted(rng, HORN_SIZES);
  const shirtColor = pick(ELITE_SHIRT_COLORS);
  const helmColor = pick(ELITE_HELM_COLORS);
  const trimColor = pick(ELITE_TRIM_COLORS);
  const shoulders = weighted(rng, SHOULDERS);
  const chest = weighted(rng, CHESTS);
  const chestSide = rng() < 0.5 ? 1 : -1;
  const collar = rng() < 0.30;
  const tusks = weighted(rng, TUSKS);
  const bulk = span(1.0, 1.10);
  const skinDark = span(0.0, 0.25);

  return {
    helmStyle,
    hornSize,
    shirtColor,
    helmColor,
    trimColor,
    shoulders,
    chest,
    chestSide,
    collar,
    tusks,
    bulk,
    skinDark
  };
}