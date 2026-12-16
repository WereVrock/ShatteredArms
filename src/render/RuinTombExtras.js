// Extra looks (variants 3 and 4) for the tomb ruin models.
import { VOID, GOLD } from './RuinPalette.js';

function sarcophagusBase(c) {
  const { block } = c;
  block(0, 0, 0, 2.3, 0.14, 1.1, { k: 0.86 });
  block(0, 0.14, 0, 2.06, 0.56, 0.84, { k: 0.97, wobble: 0.004 });
}

// Lid cracked in two and slid off, the hollow inside dark.
function splitLid(c) {
  const { mm, tone, block, rubble } = c;
  sarcophagusBase(c);
  mm.box({ x: 0, y: 0.7, z: 0, w: 1.86, h: 0.012, d: 0.66, color: tone(VOID) });
  block(-0.5, 0.0, 0.85, 1.1, 0.14, 0.9, { k: 1.08, ry: 0.35, rz: 0.12 });
  block(0.35, 0.72, -0.2, 1.1, 0.14, 0.9, { k: 1.08, ry: -0.25, rz: -0.25 });
  rubble(0, 0, 1.15, 5, 0.11);
}

// Coffin sunk and tilted into the ground, its lid propped against it.
function tiltedCoffin(c) {
  const { block, rubble } = c;
  block(0, -0.2, 0, 2.06, 0.7, 0.84, { k: 0.95, rz: 0.12, ry: 0.15 });
  block(0, 0.4, 0, 2.2, 0.12, 0.96, { k: 1.08, ry: 0.15, rz: 0.12 });
  block(-0.2, 0.0, 0.8, 2.0, 0.12, 0.9, { k: 1.05, rx: -1.15, ry: 0.15 });
  rubble(0, 0, 1.15, 6, 0.12);
}

// Obelisk toppled: the stub stands, the shaft lies broken in two.
function fallenObelisk(c) {
  const { mm, stone, block, jagged, rubble } = c;
  block(0, 0, 0, 1.1, 0.22, 1.1, { k: 0.86 });
  block(0, 0.22, 0, 0.9, 0.34, 0.9);
  jagged(0, 0.56, 0, 0.4, 5);
  mm.cyl({ x: 0.2, cy: 0.35, z: 0.9, r: 0.33, r2: 0.3, h: 1.5, seg: 4, rx: Math.PI / 2, ry: Math.PI / 4 + 0.1, color: stone(1.03, 0.05) });
  mm.cyl({ x: -0.5, cy: 0.3, z: 2.0, r: 0.3, r2: 0.0, h: 1.0, seg: 4, rx: Math.PI / 2, ry: Math.PI / 4 + 0.4, color: stone(1.06, 0.05) });
  rubble(0, 0, 0.8, 5, 0.12);
}

// A low carved stele with a rounded top and rows of glyphs.
function stele(c) {
  const { mm, stone, block, rubble, jit } = c;
  block(0, 0, 0, 1.0, 0.2, 0.7, { k: 0.86 });
  block(0, 0.2, 0, 0.7, 2.0, 0.24, { k: 1.0, wobble: 0.006 });
  mm.cyl({ x: 0, cy: 2.2, z: 0, r: 0.35, h: 0.24, seg: 12, rx: Math.PI / 2, color: stone(1.02) });
  for (let y = 0.5; y < 2.2; y += 0.26) {
    for (const s of [-1, 1]) {
      mm.box({ x: jit(0.18), y, z: s * 0.125, w: 0.08 + Math.abs(jit(0.2)), h: 0.08, d: 0.02, color: stone(0.62) });
    }
  }
  rubble(0, 0, 0.7, 4, 0.1);
}

// Only the feet and robe hem remain; the torso lies at the plinth.
function legsOnly(c) {
  const { mm, stone, block, rubble } = c;
  block(0, 0, 0, 1.18, 0.18, 1.18, { k: 0.86 });
  block(0, 0.18, 0, 0.92, 0.42, 0.92);
  block(0, 0.6, 0, 1.04, 0.12, 1.04, { k: 1.08 });
  const body = stone(1.04, 0.04);
  mm.cyl({ y: 0.72, r: 0.36, r2: 0.3, h: 0.45, seg: 10, color: body });
  c.jagged(0, 1.15, 0, 0.3, 5);
  mm.cyl({ x: 0.75, cy: 0.3, z: 0.55, r: 0.28, r2: 0.2, h: 0.8, seg: 10, rz: 1.3, ry: 0.5, color: body });
  mm.ball({ x: 1.35, y: 0.16, z: 0.2, r: 0.17, seg: 8, color: body });
  rubble(0, 0, 0.85, 4, 0.11);
}

// A seated jackal-headed guardian.
function jackal(c) {
  const { mm, tone, stone, block, rubble } = c;
  block(0, 0, 0, 1.18, 0.18, 1.18, { k: 0.86 });
  block(0, 0.18, 0, 0.92, 0.42, 0.92);
  block(0, 0.6, 0, 1.04, 0.12, 1.04, { k: 1.08 });
  const body = stone(1.04, 0.04);
  mm.ball({ x: 0, y: 1.0, z: -0.12, r: 0.34, sy: 0.9, sz: 1.2, seg: 9, color: body });
  mm.cyl({ x: 0, y: 0.72, z: 0.3, r: 0.1, r2: 0.09, h: 0.6, seg: 7, color: body });
  mm.cyl({ x: 0, y: 1.2, z: 0.1, r: 0.2, r2: 0.15, h: 0.65, seg: 8, color: body });
  mm.ball({ x: 0, y: 1.9, z: 0.1, r: 0.16, sy: 1.1, seg: 8, color: body });
  mm.cyl({ x: 0, cy: 1.88, z: 0.4, r: 0.08, r2: 0.04, h: 0.45, seg: 6, rx: Math.PI / 2, color: body });
  for (const s of [-1, 1]) mm.cone({ x: s * 0.1, y: 2.02, z: 0.04, r: 0.05, h: 0.3, seg: 4, open: false, color: body });
  mm.torus({ x: 0, y: 1.55, z: 0.1, R: 0.22, tube: 0.04, rx: Math.PI / 2, color: tone(GOLD) });
  rubble(0, 0, 0.85, 4, 0.11);
}

// Doorway sealed by the stone door, one jamb leaning.
function sealedDoor(c) {
  const { mm, tone, block, rubble } = c;
  for (const s of [-1, 1]) {
    for (let r = 0; r < 6; r++) block(s * 0.7, r * 0.34, 0, 0.4 + (r % 2) * 0.05, 0.315, 0.68);
  }
  block(0, 0.0, 0.1, 1.04, 2.0, 0.2, { k: 0.8 });
  mm.box({ x: 0, y: 1.2, z: 0.21, w: 0.5, h: 0.5, d: 0.02, color: tone(VOID) });
  block(0, 2.05, 0.04, 1.98, 0.32, 0.88, { k: 1.06 });
  block(0, 0, 0.5, 1.16, 0.11, 0.3, { k: 0.9 });
  rubble(0.3, 0.75, 0.55, 5, 0.12);
}

// One jamb stands, the lintel leans against it, the other jamb is a heap.
function lintelLeaning(c) {
  const { block, rubble, jagged } = c;
  for (let r = 0; r < 6; r++) block(-0.7, r * 0.34, 0, 0.4 + (r % 2) * 0.05, 0.315, 0.68);
  for (let r = 0; r < 2; r++) block(0.7, r * 0.34, 0, 0.44, 0.315, 0.68);
  jagged(0.7, 0.68, 0, 0.25, 4);
  block(0.1, 0.1, 0.4, 1.9, 0.32, 0.88, { k: 1.06, rz: 0.6 });
  rubble(0.4, 0.3, 0.7, 7, 0.14);
}

export const TOMB_EXTRAS = {
  tomb_sarcophagus: [splitLid, tiltedCoffin],
  tomb_obelisk: [fallenObelisk, stele],
  tomb_statue: [legsOnly, jackal],
  tomb_doorway: [sealedDoor, lintelLeaning]
};
