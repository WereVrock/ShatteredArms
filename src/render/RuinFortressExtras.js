// Extra looks (variants 3 and 4) for the fortress ruin models.
import { WOOD, WOOD_DARK, IRON, VOID } from './RuinPalette.js';

// Square tower broken down unevenly, one slit window left.
function squareTower(c) {
  const { mm, tone, block, wall, rng, jit, rubble } = c;
  const S = 1.5;
  wall(0, -S / 2, S, 0.5, 8, 0.34, 0.6, (u) => 2.7 - Math.abs(u) * 0.9 - rng() * 0.6);
  wall(0, S / 2, S, 0.5, 8, 0.34, 0.6, (u) => 1.5 - u * 0.8 + rng() * 0.5);
  for (const s of [-1, 1]) {
    for (let r = 0; r < 8; r++) {
      for (const z of [-0.3, 0.3]) {
        if (r * 0.34 < 2.3 - rng() * 1.4) block(s * S / 2, r * 0.34, z, 0.5, 0.31, 0.58, { ry: jit(0.03) });
      }
    }
  }
  mm.box({ x: 0, y: 1.2, z: -S / 2 + 0.24, w: 0.09, h: 0.5, d: 0.04, color: tone(VOID) });
  rubble(0, 0, 0.5, 7, 0.22, 0.05);
  rubble(0, 0, 1.2, 6, 0.16);
}

// Round tower reduced to a stub, the stair stones still spiralling inside.
function towerStub(c) {
  const { mm, tone, stone, jit, rubble } = c;
  const R = 0.84;
  const per = 13;
  mm.cyl({ y: 0, r: R - 0.2, h: 0.5, seg: 12, color: tone(VOID) });
  for (let r = 0; r < 4; r++) {
    for (let i = 0; i < per; i++) {
      if (r === 3 && i % 3 === 0) continue;
      const a = (i + (r % 2) * 0.5) / per * Math.PI * 2;
      mm.box({ x: Math.sin(a) * (R - 0.11), y: r * 0.36, z: Math.cos(a) * (R - 0.11),
        w: 2 * Math.PI * R / per - 0.035, h: 0.33, d: 0.26 + jit(0.025), ry: a, color: stone() });
    }
  }
  for (let i = 0; i < 6; i++) {
    const a = i * 0.7;
    mm.box({ x: Math.sin(a) * 0.38, y: 0.1 + i * 0.12, z: Math.cos(a) * 0.38, w: 0.5, h: 0.12, d: 0.24, ry: a, color: stone(1.1) });
  }
  rubble(0.5, 0.9, 0.5, 8, 0.2);
}

// Curtain wall with a low doorway and arrow slits.
function wallWithDoor(c) {
  const { mm, tone, wall, block, rng, rubble } = c;
  wall(-0.86, 0, 0.9, 0.6, 7, 0.34, 0.56, () => 2.4);
  wall(0.86, 0, 0.9, 0.6, 7, 0.34, 0.56, (u) => 2.4 - (u + 1) * 0.5 - rng() * 0.2);
  block(0, 1.7, 0, 1.0, 0.3, 0.62, { rz: 0.05 });
  block(0.05, 2.0, 0, 0.9, 0.34, 0.6);
  for (const s of [-1, 1]) {
    mm.box({ x: -0.86, y: 1.4, z: s * 0.3, w: 0.08, h: 0.5, d: 0.04, color: tone(VOID) });
  }
  rubble(0, 0.6, 0.6, 6, 0.16);
}

// Corner of two walls.
function wallCorner(c) {
  const { block, wall, rng, jit, rubble } = c;
  wall(0, 0, 2.0, 0.6, 6, 0.34, 0.56, (u) => 2.2 - (u + 1) * 0.35 - rng() * 0.2);
  for (let r = 0; r < 6; r++) {
    for (let k = 0; k < 3; k++) {
      if ((r + 0.6) * 0.34 <= 2.0 - k * 0.55 + jit(0.2)) block(-0.7, r * 0.34, 0.6 + k * 0.52, 0.6, 0.31, 0.5, { ry: jit(0.03) });
    }
  }
  rubble(0.6, 0.7, 0.5, 6, 0.16);
}

// Two gate piers with the first stones of an arch reaching out.
function archSpringers(c) {
  const { mm, stone, block, rubble } = c;
  for (const s of [-1, 1]) {
    for (let r = 0; r < 7; r++) block(s * 0.62, 0.3 + r * 0.36, 0, 0.5 - (r % 2) * 0.04, 0.33, 0.84);
    block(s * 0.62, 0, 0, 0.8, 0.3, 1.14, { k: 0.85 });
  }
  const spring = 2.85;
  const R = 0.62;
  const n = 9;
  for (let i = 0; i < n; i++) {
    if (i > 2 && i < 6) continue;
    const a = (i + 0.5) / n * Math.PI;
    mm.box({ x: Math.cos(a) * R, cy: spring + Math.sin(a) * R, z: 0, w: Math.PI * R / n - 0.015,
      h: 0.34, d: 0.84, rz: a - Math.PI / 2, color: stone(i === 4 ? 1.15 : 1.02) });
  }
  rubble(0, 0, 0.8, 6, 0.17);
}

// Gate with the portcullis bars bent and hanging.
function portcullis(c) {
  const { mm, tone, block, rubble, jit } = c;
  for (const s of [-1, 1]) {
    for (let r = 0; r < 6; r++) block(s * 0.62, 0.3 + r * 0.36, 0, 0.5, 0.33, 0.84);
    block(s * 0.62, 0, 0, 0.8, 0.3, 1.14, { k: 0.85 });
  }
  block(0, 2.5, 0, 1.7, 0.3, 0.8, { k: 1.06, rz: 0.04 });
  for (let i = -3; i <= 3; i++) {
    const x = i * 0.14;
    mm.strut([x, 2.5, 0], [x + jit(0.08), 0.75 + Math.abs(jit(0.5)), jit(0.05)], 0.022, tone(IRON), 4);
  }
  mm.strut([-0.35, 0.18, 0.7], [0.5, 0.26, 0.5], 0.07, tone(WOOD_DARK), 5);
  rubble(0, 0.3, 0.9, 6, 0.16);
}

// Rubble heap with weapons and a broken banner pole.
function campWreck(c) {
  const { mm, tone, rubble, block, jit, rng } = c;
  rubble(0, 0, 0.5, 14, 0.36);
  rubble(0, 0, 1.1, 10, 0.16);
  mm.cyl({ x: 0.6, y: 0, z: 0.4, r: 0.2, r2: 0.22, h: 0.5, seg: 9, rz: 1.45, color: tone(WOOD) });
  for (let i = 0; i < 3; i++) {
    mm.strut([-0.5 + i * 0.35, 0.1, 0.5], [-0.35 + i * 0.4 + jit(0.1), 1.1 + rng() * 0.3, 0.2], 0.03, tone(WOOD_DARK), 4, 0.02);
  }
  mm.strut([-0.3, 0.3, -0.2], [0.9, 0.5, -0.7], 0.04, tone(WOOD), 5);
  block(0.1, 0.4, 0, 0.6, 0.28, 0.34, { rx: jit(0.5), rz: jit(0.5) });
}

// Chunks of a fallen arch lying where they landed.
function archChunks(c) {
  const { mm, stone, block, rubble, jit } = c;
  for (let i = 0; i < 5; i++) {
    const a = i * 0.6;
    mm.box({ x: -0.8 + i * 0.4, cy: 0.18 + (i % 2) * 0.1, z: jit(0.4), w: 0.5, h: 0.36, d: 0.7,
      rx: jit(0.3), ry: a, rz: jit(0.4), color: stone(1.0) });
  }
  block(0, 0.3, 0, 0.9, 0.4, 0.7, { rz: 0.3, ry: 0.7 });
  rubble(0, 0, 1.0, 8, 0.2);
}

export const FORTRESS_EXTRAS = {
  fortress_tower: [squareTower, towerStub],
  fortress_wall: [wallWithDoor, wallCorner],
  fortress_gate: [archSpringers, portcullis],
  fortress_rubble: [campWreck, archChunks]
};
