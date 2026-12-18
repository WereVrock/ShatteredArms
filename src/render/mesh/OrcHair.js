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
  // Greasy strings hanging unevenly round the back and sides of the head.
  straggly: () => {
    const out = [part(ellipsoid(SKULL_R * 0.96, 0.05, SKULL_R * 0.98), 0, 0.085, -0.02)];
    const strands = [
      [-0.11, 0.02, -0.06, 0.30], [-0.07, 0.0, -0.13, 0.38], [0.0, 0.0, -0.16, 0.26],
      [0.08, 0.01, -0.12, 0.42], [0.12, 0.03, -0.05, 0.22], [0.04, 0.1, -0.14, 0.18]
    ];
    for (const [x, y, z, len] of strands) {
      out.push(limb([x, y, z], [x * 1.25, y - len * 0.6, z - 0.03], 0.02, 0.014, 5));
      out.push(limb([x * 1.25, y - len * 0.6, z - 0.03], [x * 1.1, y - len, z + 0.01], 0.014, 0.004, 5));
    }
    return out;
  },
  // Matted, hacked-off tufts pointing every which way, none of them matching.
  matted: () => {
    const out = [part(ellipsoid(SKULL_R * 0.95, 0.04, SKULL_R * 0.97), 0, 0.09, -0.02)];
    const tufts = [
      [-0.09, -0.5, 0.07, 0.9, 0.5], [0.04, -0.1, 0.1, 0.2, -0.3], [0.1, 0.3, 0.06, 0.8, -0.6],
      [-0.05, 0.6, 0.12, 0.5, 0.2], [0.07, 0.9, 0.08, 1.2, 0.4], [-0.11, 0.2, 0.09, 1.1, 0.7]
    ];
    for (const [x, a, len, tilt, roll] of tufts) {
      const p = onSkull(a, x, -0.012);
      out.push(part(cone(0.03 + Math.abs(x) * 0.1, len, 4), p[0], p[1], p[2], -a - tilt * 0.5, 0, roll));
    }
    return out;
  },
  // Mostly gone: a ragged fringe round the ears and a couple of tufts on top.
  patchy: () => {
    const out = [];
    for (const s of [-1, 1]) {
      out.push(part(ellipsoid(0.03, 0.05, 0.07), s * 0.135, 0.01, -0.03, 0, 0, s * 0.3));
      out.push(limb([s * 0.13, 0.0, -0.08], [s * 0.14, -0.13, -0.1], 0.022, 0.006, 5));
    }
    out.push(part(cone(0.026, 0.09, 4), 0.03, 0.15, 0.0, 0.2, 0, -0.5));
    out.push(part(cone(0.022, 0.06, 4), -0.05, 0.14, -0.06, -0.3, 0, 0.6));
    out.push(part(ellipsoid(0.06, 0.03, 0.05), 0, 0.07, -0.145));
    return out;
  },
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
  }
};

// Index = hairStyle; null is bald. OrcBodyBuilder.rollHair picks through HAIR_ROLL_POOL.
export const HAIR_STYLES = [null, 'mohawk', 'mane', 'spikes', 'straggly', 'matted', 'patchy'];
// Weighted pool of HAIR_STYLES indices (0 = bald): roughly half bald, a fifth mohawk.
export const HAIR_ROLL_POOL = [0, 0, 0, 0, 0, 0, 1, 1, 1, 2, 3, 4, 5, 6];
export const ORC_HAIR_STYLE_COUNT = HAIR_STYLES.length;

// Merged hair geometry for a style index, in head space (null when bald).
export function orcHairGeometry(style) {
  const name = HAIR_STYLES[style];
  if (!name) return null;
  return cachedGeometry(`race.orc.hair3.${name}`, () => mergeGeometries(BUILDERS[name]()));
}
