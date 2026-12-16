// Extra looks (variants 3 and 4) for the village well, fence and cart.
import { WOOD, WOOD_DARK, IRON, SACK } from './RuinPalette.js';

function wellRing(c, rows, skip) {
  const { mm, stone, jit } = c;
  const per = 11;
  for (let r = 0; r < rows; r++) {
    for (let i = 0; i < per; i++) {
      if (skip(r, i)) continue;
      const a = (i + r * 0.5) / per * Math.PI * 2;
      mm.box({ x: Math.sin(a) * 0.52, y: r * 0.23, z: Math.cos(a) * 0.52,
        w: 0.29, h: 0.215, d: 0.2 + jit(0.02), ry: a + jit(0.05), color: stone() });
    }
  }
}

// Well covered with planks, the bucket left on the ground.
function coveredWell(c) {
  const { mm, tone, rubble, jit } = c;
  wellRing(c, 3, () => false);
  for (let i = 0; i < 5; i++) {
    mm.box({ x: -0.4 + i * 0.2 + jit(0.01), y: 0.7, z: jit(0.05), w: 0.17, h: 0.05, d: 1.3,
      ry: jit(0.08), color: tone(WOOD, 1, 0.2) });
  }
  mm.cyl({ x: 0.85, y: 0, z: 0.5, r: 0.12, r2: 0.15, h: 0.22, seg: 9, color: tone(WOOD) });
  mm.torus({ x: 0.85, y: 0.22, z: 0.5, R: 0.13, tube: 0.012, rx: Math.PI / 2, color: tone(IRON) });
  rubble(0, 0, 0.85, 4, 0.12);
}

// Collapsed well: half the ring, the frame fallen across it.
function brokenWell(c) {
  const { mm, tone, rubble } = c;
  wellRing(c, 3, (r, i) => (r > 0 && i > 5) || (r === 0 && i === 8));
  mm.strut([-0.55, 0, 0], [-0.4, 1.5, 0], 0.055, tone(WOOD), 5);
  mm.strut([-0.4, 1.5, 0], [0.9, 0.35, 0.3], 0.05, tone(WOOD_DARK), 5);
  mm.strut([0.5, 0.1, -0.5], [1.0, 0.1, 0.5], 0.04, tone(WOOD), 5);
  rubble(0.3, 0.2, 0.9, 9, 0.15);
}

// Gate post with a plank gate hanging from one hinge.
function hangingGate(c) {
  const { mm, tone, jit } = c;
  mm.strut([0, -0.1, 0], [jit(0.05), 1.5, 0], 0.12, tone(WOOD), 6, 0.1);
  for (const y of [0.5, 0.95]) {
    mm.strut([0.05, y + 0.45, 0.02], [0.4, y - 0.05, 0.05], 0.04, tone(WOOD, 1.1), 4);
  }
  for (const [y, len] of [[0.35, 0.5], [0.65, 0.45], [0.95, 0.4]]) {
    mm.box({ x: 0.28, cy: y, z: 0.04, w: len, h: 0.1, d: 0.05, rz: -0.55, color: tone(WOOD, 1.05, 0.2) });
  }
  mm.torus({ x: 0.04, y: 1.2, R: 0.09, tube: 0.015, rx: Math.PI / 2, color: tone(IRON) });
}

// Wattle fence stakes with weaving half unravelled.
function wattleStakes(c) {
  const { mm, tone, jit } = c;
  for (let i = 0; i < 4; i++) {
    const x = -0.3 + i * 0.2;
    mm.strut([x, -0.1, 0], [x + jit(0.04), 0.95 + jit(0.25), 0], 0.045, tone(WOOD), 5, 0.03);
  }
  for (const y of [0.3, 0.55]) {
    for (let i = 0; i < 3; i++) {
      if (i === 2 && y > 0.4) continue;
      mm.strut([-0.3 + i * 0.2, y + (i % 2) * 0.05, 0.05], [-0.1 + i * 0.2, y + ((i + 1) % 2) * 0.05, -0.05],
        0.02, tone(SACK, 0.8), 4);
    }
  }
  mm.strut([0.3, 0.05, 0.25], [0.55, 0.1, 0.1], 0.015, tone(SACK, 0.8), 4);
}

// Cart flipped on its back, wheels in the air.
function overturnedCart(c) {
  const { mm, tone, jit, rubble } = c;
  for (let i = 0; i < 5; i++) {
    mm.box({ x: 0, cy: 0.45 + i * 0.01, z: -0.34 + i * 0.17, w: 1.5, h: 0.07, d: 0.155, rz: 0.1 + jit(0.02),
      color: tone(WOOD, 1.05, 0.18) });
  }
  for (const s of [-1, 1]) {
    mm.box({ x: 0, y: 0.04, z: s * 0.44, w: 1.5, h: 0.4, d: 0.055, rz: 0.1, color: tone(WOOD, 1, 0.18) });
  }
  const wheel = (x, y, z, flat, R = 0.37) => {
    mm.torus({ x, y, z, R, tube: 0.055, rx: flat ? Math.PI / 2 : 0, seg: 18, color: tone(WOOD_DARK) });
    for (let k = 0; k < 4; k++) {
      const a = k / 4 * Math.PI + 0.2;
      const dx = Math.cos(a) * (R - 0.02);
      const dy = Math.sin(a) * (R - 0.02);
      mm.strut([x - dx, flat ? y : y - dy, flat ? z - dy : z], [x + dx, flat ? y : y + dy, flat ? z + dy : z], 0.027, tone(WOOD), 4);
    }
  };
  wheel(-0.1, 0.9, -0.55, true, 0.35);
  wheel(0.5, 0.06, 0.8, true);
  mm.strut([-0.1, 0.8, -0.55], [-0.1, 0.45, 0.4], 0.045, tone(WOOD_DARK), 5);
  mm.strut([0.7, 0.1, -0.3], [1.4, 0.08, -0.5], 0.045, tone(WOOD), 5);
  rubble(0, 0, 0.9, 3, 0.1);
}

// Small handcart with one wheel, handles down on the ground.
function handcart(c) {
  const { mm, tone, jit, rng } = c;
  for (let i = 0; i < 4; i++) {
    mm.box({ x: 0, y: 0.38, z: -0.27 + i * 0.18, w: 1.0, h: 0.06, d: 0.16, rz: jit(0.02), color: tone(WOOD, 1.05, 0.18) });
  }
  for (const s of [-1, 1]) {
    mm.box({ x: 0, y: 0.44, z: s * 0.36, w: 1.0, h: 0.28, d: 0.05, color: tone(WOOD, 1, 0.18) });
    mm.strut([-0.5, 0.36, s * 0.3], [-1.35, 0.06, s * 0.36], 0.04, tone(WOOD), 5);
  }
  mm.box({ x: 0.5, y: 0.44, z: 0, w: 0.05, h: 0.28, d: 0.72, color: tone(WOOD, 1, 0.18) });
  mm.torus({ x: 0.15, y: 0.3, z: 0, R: 0.3, tube: 0.05, seg: 16, ry: Math.PI / 2, color: tone(WOOD_DARK) });
  mm.strut([0.15, 0.3, -0.3], [0.15, 0.3, 0.3], 0.03, tone(WOOD), 4);
  mm.ico({ x: 0, y: 0.5, z: 0.1, r: 0.2, sy: 0.75, ry: rng() * 3, color: tone(SACK, 1, 0.15) });
}

export const VILLAGE_PROP_EXTRAS = {
  village_well: [coveredWell, brokenWell],
  village_fence: [hangingGate, wattleStakes],
  village_cart: [overturnedCart, handcart]
};
