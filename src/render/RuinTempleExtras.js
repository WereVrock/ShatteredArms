// Extra looks (variants 3 and 4) for the temple ruin models. Drawn like the
// base ones in RuinModelBuilder: model space, origin at the base centre.

// A column that has begun to lean, drums slipping out of line.
function leaningColumn(c) {
  const { mm, stone, block, jagged, rubble } = c;
  block(0, 0, 0, 1.34, 0.16, 1.34);
  block(0, 0.16, 0, 1.12, 0.14, 1.12, { k: 1.05 });
  for (let i = 0; i < 5; i++) {
    mm.cyl({ x: i * i * 0.02, y: 0.32 + i * 0.5, r: 0.48 - i * 0.01, r2: 0.46 - i * 0.01, h: 0.47,
      seg: 14, rz: -i * 0.04, color: stone(0.88, 0.07) });
  }
  jagged(0.34, 2.8, 0, 0.4, 6);
  rubble(0, 0, 0.9, 6, 0.16);
}

// Only the stump stands; the shaft lies in pieces beside it.
function brokenShaft(c) {
  const { mm, stone, block, jagged, rubble, jit } = c;
  block(0, 0, 0, 1.34, 0.16, 1.34);
  block(0, 0.16, 0, 1.12, 0.14, 1.12, { k: 1.05 });
  mm.cyl({ y: 0.32, r: 0.5, r2: 0.48, h: 0.55, seg: 14, color: stone(0.88, 0.07) });
  jagged(0, 0.87, 0, 0.42, 6);
  for (let i = 0; i < 3; i++) {
    mm.cyl({ x: 0.85 + i * 0.5, cy: 0.38, z: 0.55 + i * 0.12, r: 0.38, h: 0.5, seg: 12,
      rz: Math.PI / 2, ry: jit(0.5), color: stone(0.92) });
  }
  rubble(0, 0, 0.9, 6, 0.15);
}

// Drums heaped upright, one tipped over the others.
function drumStack(c) {
  const { mm, stone, rubble, jit } = c;
  mm.cyl({ x: -0.25, y: 0, r: 0.46, r2: 0.45, h: 0.5, seg: 14, color: stone(0.9) });
  mm.cyl({ x: -0.22, y: 0.5, r: 0.45, r2: 0.44, h: 0.42, seg: 14, color: stone(0.88) });
  mm.cyl({ x: 0.5, cy: 0.38, z: 0.3, r: 0.38, h: 0.7, seg: 12, rz: Math.PI / 2, ry: 0.6 + jit(0.3), color: stone(0.95) });
  rubble(0, 0, 0.9, 6, 0.14);
}

// The capital that crowned a column, now on the ground.
function fallenCapital(c) {
  const { mm, stone, block, rubble } = c;
  block(0, 0, 0, 1.28, 0.2, 1.28, { k: 1.08, ry: 0.3, rz: 0.08 });
  mm.cyl({ x: 0.1, y: 0.2, z: 0, r: 0.62, r2: 0.42, h: 0.16, seg: 14, rz: 0.08, color: stone(1.1) });
  mm.cyl({ x: -0.75, cy: 0.38, z: 0.55, r: 0.4, h: 0.55, seg: 12, rz: Math.PI / 2, ry: 0.5, color: stone(0.9) });
  rubble(0, 0, 0.9, 6, 0.14);
}

// Stepped platform of an altar whose top is gone, a bowl left on it.
function steppedAltar(c) {
  const { mm, tone, stone, block, rubble } = c;
  block(0, 0, 0, 1.75, 0.18, 1.3);
  block(0, 0.18, 0, 1.45, 0.18, 1.06, { k: 1.04 });
  block(0, 0.36, 0, 1.12, 0.18, 0.8, { k: 1.08 });
  mm.cyl({ x: 0.1, y: 0.54, r: 0.22, r2: 0.38, h: 0.2, seg: 12, color: stone(0.85) });
  mm.disc({ x: 0.1, y: 0.735, r: 0.32, color: tone([0.04, 0.035, 0.03]) });
  block(-0.9, 0, 0.65, 0.5, 0.2, 0.34, { k: 1.1, ry: 0.5 });
  rubble(0, 0, 1.1, 6, 0.13);
}

// Altar knocked on its side.
function toppledAltar(c) {
  const { block, rubble } = c;
  block(0, 0, 0, 1.75, 0.16, 1.22, { k: 0.86, ry: 0.1 });
  block(0.1, 0.16, 0.1, 1.2, 0.66, 0.72, { k: 0.94, rx: 1.2, ry: 0.3, wobble: 0.01 });
  block(-0.8, 0.0, 0.6, 1.0, 0.16, 0.9, { k: 1.1, rz: 0.3, ry: 0.4 });
  rubble(0, 0, 1.1, 7, 0.14);
}

// Two long beams of the entablature, one propped on rubble.
function fallenBeams(c) {
  const { block, rubble, jit } = c;
  block(0, -0.04, -0.2, 1.9, 0.3, 0.55, { ry: jit(0.05) });
  for (let i = -3; i <= 3; i++) block(i * 0.26, 0.26, -0.2, 0.12, 0.13, 0.5, { k: 0.9 });
  block(0.1, 0.35, 0.35, 1.7, 0.28, 0.5, { rz: 0.28, ry: 0.15, k: 1.05 });
  rubble(0.9, 0.2, 0.6, 5, 0.2);
  rubble(0, 0.1, 1.0, 6, 0.14);
}

// The triangular gable standing on its edge against a heap of blocks.
function standingGable(c) {
  const { block, rubble, jit } = c;
  for (let r = 0; r < 5; r++) {
    const w = 1.7 - r * 0.34;
    block(0, r * 0.26, 0, w, 0.24, 0.34, { k: 1.0 + r * 0.02, ry: jit(0.03) });
  }
  block(0.55, 0, 0.5, 0.9, 0.3, 0.5, { ry: 0.3 });
  block(-0.5, 0.0, 0.55, 0.7, 0.25, 0.45, { ry: -0.4 });
  rubble(0, 0.2, 1.0, 8, 0.15);
}

export const TEMPLE_EXTRAS = {
  temple_column: [leaningColumn, brokenShaft],
  temple_drum: [drumStack, fallenCapital],
  temple_altar: [steppedAltar, toppledAltar],
  temple_pediment: [fallenBeams, standingGable]
};
