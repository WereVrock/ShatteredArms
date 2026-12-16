// ===== src/render/mesh/OrcHair.js =====
// Hair for the orc builds (OrcBodyBuilder.js). Every style is authored in HEAD
// space: origin at the skull centre, +Y up, +Z the face. The builder places it
// on the rank orc's head or the brute's (lower, further forward) head, so one
// set of styles serves both. Only bare-headed, non-officer, close tiers get hair.
// Style 0 is bald; the rest are listed in HAIR_STYLES.
import { cachedGeometry } from './MeshCache.js';
import { mergeGeometries } from './MeshMerge.js';
import { ellipsoid, cone, part, limb } from './RaceBodyParts.js';
import * as THREE from 'three';

// Dark shades stay the most common (they come first and are repeated), with a
// few rare colours: rust red, ash grey, bone white, dirty tan.
export const ORC_HAIR_COLORS = [
  0x14100c, 0x2a1a10, 0x1c1c1c, 0x14100c, 0x241608, 0x1c1c1c,
  0x5a2a14, 0x7a3a1a, 0x6e6a60, 0xb8b2a0, 0x8a7448
];

const SKULL_R = 0.155;

// A point on the skull top, polar angle a from straight up (negative = toward
// the brow, positive = toward the nape), `lift` above the surface.
function onSkull(a, side = 0, lift = 0) {
  const r = SKULL_R + lift;
  return [side, Math.cos(a) * r, -Math.sin(a) * r * 1.05];
}

function ridge(count, from, to, w, h, d) {
  const out = [];
  for (let i = 0; i < count; i++) {
    const a = from + (to - from) * (i / Math.max(1, count - 1));
    const p = onSkull(a, 0, 0.012);
    out.push(part(new THREE.BoxGeometry(w, h, d), p[0], p[1], p[2], -a));
  }
  return out;
}

const BUILDERS = {
  // Tall spiked crest brow to nape.
  mohawk: () => ridge(6, -0.75, 1.1, 0.035, 0.085, 0.062),
  // Low shaved crest: sides and back are bare, only a short stubble strip.
  stubbleCrest: () => ridge(5, -0.6, 0.5, 0.05, 0.03, 0.06),
  // Bun high at the back of the crown with a short tail.
  topknot: () => [
    part(new THREE.CylinderGeometry(0.03, 0.05, 0.07, 7), 0, 0.14, -0.04, -0.2),
    part(ellipsoid(0.055, 0.05, 0.055), 0, 0.2, -0.055),
    part(cone(0.045, 0.16, 6), 0, 0.15, -0.14, -2.1)
  ],
  // Cap of hair and a thick tail hanging down the spine.
  ponytail: () => [
    part(ellipsoid(SKULL_R * 0.98, 0.075, SKULL_R * 1.02), 0, 0.085, -0.012),
    part(ellipsoid(0.04, 0.04, 0.04), 0, 0.02, -0.168),
    limb([0, 0.02, -0.17], [0, -0.17, -0.24], 0.036, 0.024, 6),
    limb([0, -0.17, -0.24], [0, -0.36, -0.22], 0.024, 0.008, 6)
  ],
  // Two thin braids off the back of the head, tied with a knot.
  twinBraids: () => [
    part(ellipsoid(SKULL_R * 0.97, 0.06, SKULL_R * 1.0), 0, 0.095, -0.01),
    ...[-1, 1].flatMap((s) => [
      limb([s * 0.085, 0.0, -0.13], [s * 0.1, -0.16, -0.17], 0.026, 0.02, 5),
      limb([s * 0.1, -0.16, -0.17], [s * 0.09, -0.3, -0.15], 0.02, 0.008, 5),
      part(ellipsoid(0.026, 0.026, 0.026, 5, 4), s * 0.1, -0.16, -0.17)
    ])
  ],
  // Shaggy mane: cones spraying up and back from crown to nape.
  mane: () => {
    const out = [part(ellipsoid(SKULL_R * 0.97, 0.06, SKULL_R * 1.0), 0, 0.1, -0.01)];
    const tufts = [
      [0, -0.35, 0.12, 0, 0.0], [-0.06, 0.05, 0.14, 0.4, 0.0], [0.06, 0.05, 0.14, 0.4, 0.0],
      [-0.1, 0.5, 0.13, 0.7, 0.2], [0.1, 0.5, 0.13, 0.7, -0.2], [0, 0.55, 0.16, 0.9, 0],
      [-0.12, 0.95, 0.15, 1.1, 0.25], [0.12, 0.95, 0.15, 1.1, -0.25], [0, 1.05, 0.18, 1.2, 0]
    ];
    for (const [x, a, len, tilt, roll] of tufts) {
      const p = onSkull(a, x, -0.01);
      out.push(part(cone(0.034, len, 5), p[0], p[1], p[2], -a - tilt * 0.6, 0, roll));
    }
    return out;
  },
  // Ring of upright spikes round the crown, like a crude crown of thorns.
  spikes: () => {
    const out = [];
    for (let i = 0; i < 7; i++) {
      const t = (i / 7) * Math.PI * 2;
      const x = Math.sin(t) * 0.105;
      const z = Math.cos(t) * 0.105 - 0.01;
      out.push(part(cone(0.024, 0.115, 5), x, 0.125, z, Math.cos(t) * 0.35, 0, -Math.sin(t) * 0.35));
    }
    out.push(part(cone(0.03, 0.14, 5), 0, 0.15, -0.01));
    return out;
  },
  // Close-cropped scalp: a thin dark cap, no length at all.
  cropped: () => [part(ellipsoid(SKULL_R * 0.99, 0.115, SKULL_R * 1.03), 0, 0.045, -0.006)],
  // One heavy side-swept forelock over the brow plus a short back.
  forelock: () => [
    part(ellipsoid(SKULL_R * 0.97, 0.07, SKULL_R * 1.0), 0, 0.09, -0.012),
    limb([0.0, 0.14, 0.04], [0.09, 0.14, 0.15], 0.04, 0.026, 6),
    limb([0.09, 0.14, 0.15], [0.13, 0.07, 0.16], 0.026, 0.01, 6)
  ]
};

// Index = hairStyle roll; 0 is bald. Rolled by OrcBodyBuilder.rollOrc.
export const HAIR_STYLES = [null, 'mohawk', 'stubbleCrest', 'topknot', 'ponytail',
  'twinBraids', 'mane', 'spikes', 'cropped', 'forelock'];
export const ORC_HAIR_STYLE_COUNT = HAIR_STYLES.length;

// Merged hair geometry for a style index, in head space (null when bald).
export function orcHairGeometry(style) {
  const name = HAIR_STYLES[style];
  if (!name) return null;
  return cachedGeometry(`race.orc.hair2.${name}`, () => mergeGeometries(BUILDERS[name]()));
}
