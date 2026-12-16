// Extra looks (variants 3 and 4) for the aqueduct ruin models.
import { VOID } from './RuinPalette.js';

// Courses of a pier, each shifted a little by `lean`.
function stack(c, x, rows, size, lean = 0) {
  for (let r = 0; r < rows; r++) {
    const y = 0.34 + r * 0.38;
    const ox = x + r * lean;
    for (const s of [-1, 1]) {
      if (r % 2) c.block(ox + s * size / 4, y, 0, size / 2 - 0.03, 0.35, size);
      else c.block(ox, y, s * size / 4, size, 0.35, size / 2 - 0.03);
    }
  }
  c.block(x, 0, 0, size + 0.26, 0.34, size + 0.26, { k: 0.85 });
}

// Pier with the corbels of both arches still on it.
function corbelPillar(c) {
  const { block, jagged, rubble } = c;
  stack(c, 0, 9, 0.98);
  const top = 0.34 + 9 * 0.38;
  for (const s of [-1, 1]) {
    block(s * 0.62, top - 0.4, 0, 0.5, 0.3, 0.9, { k: 1.08 });
    block(s * 0.8, top - 0.1, 0, 0.4, 0.28, 0.86, { k: 1.1, rz: s * 0.4 });
  }
  jagged(0, top, 0, 0.5, 7);
  rubble(0, 0, 1.0, 8, 0.17);
}

// Pier slumping sideways, courses slipping out of line.
function leaningPillar(c) {
  const { jagged, rubble } = c;
  stack(c, 0, 8, 0.98, 0.055);
  jagged(0.44, 0.34 + 8 * 0.38, 0, 0.5, 8);
  rubble(0.6, 0, 1.1, 10, 0.2);
}

// One pier and a half arch reaching out over nothing.
function halfArch(c) {
  const { mm, stone, block, rubble } = c;
  stack(c, -1.12, 9, 0.84);
  block(-1.1, 3.74, 0, 0.98, 0.16, 1.04, { k: 1.1 });
  stack(c, 1.12, 3, 0.84);
  const spring = 3.9;
  const R = 0.86;
  const n = 11;
  for (let i = 6; i < n; i++) {
    const a = (i + 0.5) / n * Math.PI;
    mm.box({ x: Math.cos(a) * R, cy: spring + Math.sin(a) * R, z: 0, w: Math.PI * R / n - 0.015,
      h: 0.38, d: 0.96, rz: a - Math.PI / 2, color: stone(1.02) });
  }
  for (let r = 0; r < 4; r++) block(-1.12 + 0.5 + r * 0.05, spring + r * 0.28, 0, 0.6, 0.26, 0.88);
  rubble(0.5, 0.2, 0.8, 8, 0.2);
}

// Both piers cut short, the arch lying in a heap of voussoirs.
function fallenArch(c) {
  const { mm, stone, block, rubble, jit } = c;
  stack(c, -1.12, 4, 0.84);
  stack(c, 1.12, 5, 0.84);
  for (let i = 0; i < 9; i++) {
    mm.box({ x: jit(0.9), cy: 0.2 + (i % 3) * 0.12, z: jit(0.5), w: 0.4, h: 0.38, d: 0.96,
      rx: jit(0.4), ry: jit(2), rz: jit(1), color: stone(1.02) });
  }
  block(0, 0.1, 0.5, 1.0, 0.26, 0.9, { ry: 0.4 });
  rubble(0, 0, 1.4, 6, 0.15);
}

// Dressed blocks, still neatly stacked.
function neatStack(c) {
  const { block, rubble } = c;
  block(0, 0, 0, 1.55, 0.4, 1.1, { k: 0.95 });
  block(0.05, 0.4, 0, 1.45, 0.4, 1.0, { k: 1.02, ry: 0.05 });
  block(-0.1, 0.8, 0.03, 1.2, 0.4, 0.9, { k: 1.07, ry: -0.08 });
  rubble(0, 0, 1.05, 5, 0.14);
}

// Section of the open water channel, tipped over.
function troughSection(c) {
  const { mm, tone, block, rubble } = c;
  block(0, 0, 0, 1.6, 0.2, 0.95, { rz: 0.15, ry: 0.4 });
  block(0, 0.2, -0.38, 1.6, 0.5, 0.2, { rz: 0.15, ry: 0.4, k: 1.08 });
  block(-0.3, 0.1, 0.55, 1.5, 0.2, 0.5, { rx: -0.9, ry: 0.4, k: 1.08 });
  mm.box({ x: 0, y: 0.21, z: 0, w: 1.3, h: 0.02, d: 0.5, rz: 0.15, ry: 0.4, color: tone(VOID) });
  rubble(0, 0, 1.0, 6, 0.15);
}

// A clay-lined pipe standing on end.
function uprightPipe(c) {
  const { mm, tone, stone, rubble } = c;
  mm.cyl({ y: 0, r: 0.36, r2: 0.34, h: 0.7, seg: 12, color: stone(0.95), open: true });
  mm.cyl({ y: 0, r: 0.3, r2: 0.29, h: 0.66, seg: 12, color: tone(VOID), open: true });
  mm.torus({ y: 0.68, R: 0.35, tube: 0.04, rx: Math.PI / 2, seg: 14, color: stone(1.1) });
  mm.disc({ y: 0.02, r: 0.3, color: tone(VOID) });
  rubble(0, 0, 0.7, 5, 0.12);
}

// Lengths of pipe in a row, one cracked in half.
function pipeRun(c) {
  const { mm, tone, stone, rubble, jit } = c;
  for (let i = 0; i < 3; i++) {
    mm.cyl({ x: jit(0.06), cy: 0.3, z: -0.8 + i * 0.7, r: 0.3, r2: 0.3, h: 0.62, seg: 10, rx: Math.PI / 2,
      ry: jit(0.12), color: stone(0.95), open: true });
    mm.disc({ x: 0, y: 0.05, z: -0.8 + i * 0.7, r: 0.15, color: tone(VOID) });
  }
  rubble(0, 0, 0.75, 5, 0.1);
}

export const AQUEDUCT_EXTRAS = {
  aqueduct_pillar: [corbelPillar, leaningPillar],
  aqueduct_arch: [halfArch, fallenArch],
  aqueduct_block: [neatStack, troughSection],
  aqueduct_pipe: [uprightPipe, pipeRun]
};
