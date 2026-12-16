// Extra looks for the ruined village hut (RuinModelBuilder.villageHut keeps
// variants 0-2). Each builder draws into the same drawing context, stays inside
// the hut's footprint (about 1.9 x 1.5, collision radius in RuinConfig) and is
// no taller than its 1.8 height, so the sim does not care which one shows.

const WOOD = [0.23, 0.14, 0.075];
const WOOD_DARK = [0.13, 0.08, 0.045];
const CHAR = [0.04, 0.034, 0.03];
const ASH = [0.15, 0.14, 0.125];
const THATCH = [0.34, 0.25, 0.09];
const PLASTER = [0.62, 0.55, 0.42];
const VOID = [0.025, 0.022, 0.02];
const IRON = [0.07, 0.07, 0.08];

const W = 1.84;
const D = 1.44;

// Stone footing every hut stands on: two courses along the walls.
function footing(c, full = true) {
  const { block } = c;
  for (const s of [-1, 1]) {
    c.wall(0, s * D / 2, W + 0.14, 0.22, 2, 0.17, 0.34, () => 1);
    if (!full) continue;
    for (let z = -D / 2 + 0.2; z < D / 2 - 0.1; z += 0.3) {
      block(s * W / 2, 0, z, 0.22, 0.16, 0.28);
      block(s * W / 2, 0.17, z, 0.22, 0.15, 0.28);
    }
  }
}

// Stone chimney stack, `rows` high.
function chimney(c, x, z, rows) {
  for (let r = 0; r < rows; r++) c.block(x, 0.32 + r * 0.24, z, 0.34, 0.22, 0.32, { k: 0.85 });
}

// Burnt out: soot-black stubs, fallen charred beams, ash, the chimney left.
function burntShell(c) {
  const { mm, tone, jit, rng, rubble } = c;
  footing(c);
  mm.box({ x: 0, y: 0.31, z: 0, w: W - 0.2, h: 0.03, d: D - 0.2, color: tone(ASH, 1, 0.2) });
  const wallStub = (len, place) => {
    const n = Math.round(len / 0.23);
    for (let i = 0; i < n; i++) {
      const u = (i + 0.5) / n - 0.5;
      const h = rng() < 0.3 ? 0.1 + rng() * 0.25 : 0.3 + rng() * 0.55;
      place(u * len, h, len / n + 0.005);
    }
  };
  const panel = (x, z, w, d, h) => mm.box({ x, y: 0.32, z, w, h, d, color: tone(CHAR, 1.5, 0.35) });
  wallStub(W, (x, h, w) => panel(x, D / 2 - 0.02, w, 0.12, h));
  wallStub(W, (x, h, w) => panel(x, -D / 2 + 0.02, w, 0.12, h));
  wallStub(D, (z, h, w) => panel(-W / 2 + 0.02, z, 0.12, w, h));
  wallStub(D, (z, h, w) => { if (rng() < 0.6) panel(W / 2 - 0.02, z, 0.12, w, h); });
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const h = 0.5 + rng() * 0.75;
      mm.strut([sx * W / 2, 0.3, sz * D / 2], [sx * W / 2 + jit(0.08), 0.3 + h, sz * D / 2 + jit(0.08)],
        0.065, tone(CHAR, 1.3), 5, 0.045);
    }
  }
  // Roof beams that came down, slanting across the floor.
  mm.strut([-W / 2 + 0.1, 0.34, -0.3], [0.45, 0.9, 0.35], 0.055, tone(CHAR, 1.2), 5);
  mm.strut([W / 2 - 0.1, 0.34, 0.45], [-0.25, 0.62, -0.2], 0.05, tone(CHAR, 1.1), 5);
  mm.strut([0.1, 0.33, 0.55], [0.85, 0.36, -0.5], 0.045, tone(CHAR), 5);
  chimney(c, -0.62, -0.62, 7);
  c.jagged(-0.62, 0.32 + 7 * 0.24, -0.62, 0.2, 3);
  rubble(0.6, 0.3, 0.45, 4, 0.12, 0.3);
}

// Stone cottage: coursed walls, one gable still standing high.
function stoneCottage(c) {
  const { mm, tone, block, rng, jit, rubble } = c;
  const col = (r) => 0.9 + r * 0.01;
  // Front and back: broken down to uneven heights, door gap in front.
  const lowTop = (u) => 0.65 + rng() * 0.5 + Math.abs(u) * 0.2;
  c.wall(0.0, -D / 2, W, 0.3, 6, 0.24, 0.42, lowTop);
  c.wall(0.0, D / 2, W, 0.3, 6, 0.24, 0.42, (u) => (Math.abs(u) < 0.2 ? 0 : lowTop(u)));
  // Door lintel fallen to one side.
  block(0.45, 0.02, D / 2 + 0.3, 0.7, 0.18, 0.28, { k: 1.1, ry: 0.5 });
  // Gable end: stepped up, rows shrinking.
  for (let r = 0; r < 8; r++) {
    const w = D - 0.1 - Math.max(0, r - 3) * 0.28;
    block(-W / 2, r * 0.22, jit(0.03), 0.3, 0.2, w, { k: col(r) });
  }
  mm.box({ x: -W / 2 + 0.12, y: 0.62, z: 0.1, w: 0.04, h: 0.34, d: 0.22, color: tone(VOID) });
  // Other end almost gone.
  for (let r = 0; r < 3; r++) {
    for (let z = -D / 2 + 0.3; z < D / 2 - 0.2; z += 0.4) {
      if (rng() < 0.7) block(W / 2, r * 0.22, z + jit(0.04), 0.3, 0.2, 0.38);
    }
  }
  // A couple of rafters left pointing at the gable.
  for (const z of [-0.4, 0.3]) {
    mm.strut([-W / 2 + 0.1, 1.65, z], [0.3, 1.0, z + jit(0.05)], 0.04, tone(WOOD_DARK), 5);
  }
  mm.strut([0.0, 0.3, -0.2], [0.7, 0.55, 0.3], 0.045, tone(WOOD, 1, 0.2), 5);
  rubble(0.2, 0.0, 0.55, 8, 0.18, 0.02);
  rubble(0.0, 0.0, 1.05, 4, 0.14);
}

// The roof fell in: low plaster walls, a heap of thatch and rafters on the floor.
function fallenRoof(c) {
  const { mm, tone, jit, rng, rubble } = c;
  footing(c);
  const slats = (len, place) => {
    const n = Math.round(len / 0.23);
    for (let i = 0; i < n; i++) {
      const u = (i + 0.5) / n - 0.5;
      place(u * len, 0.3 + rng() * 0.38, len / n + 0.005);
    }
  };
  const panel = (x, z, w, d, h) => mm.box({ x, y: 0.32, z, w, h, d, color: tone(PLASTER, 0.95, 0.1) });
  slats(W, (x, h, w) => { if (Math.abs(x) > 0.27) panel(x, D / 2 - 0.02, w, 0.12, h); });
  slats(W, (x, h, w) => panel(x, -D / 2 + 0.02, w, 0.12, h));
  slats(D, (z, h, w) => panel(-W / 2 + 0.02, z, 0.12, w, h));
  slats(D, (z, h, w) => panel(W / 2 - 0.02, z, 0.12, w, h));
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1]]) {
    const h = 0.55 + rng() * 0.45;
    mm.box({ x: sx * W / 2, y: 0.3, z: sz * D / 2, w: 0.13, h, d: 0.13, color: tone(WOOD) });
  }
  // Thatch heap and the ridge pole lying in it.
  mm.ico({ x: 0.05, y: 0.34, z: 0, r: 0.72, sx: 1.2, sy: 0.38, sz: 0.85, ry: jit(0.4),
    color: tone(THATCH, 0.9, 0.2) });
  mm.ico({ x: -0.4, y: 0.34, z: 0.2, r: 0.4, sy: 0.55, ry: rng() * 3, color: tone(THATCH, 1.05, 0.2) });
  mm.strut([-W / 2 - 0.05, 0.4, 0.15], [W / 2 - 0.2, 0.62, -0.25], 0.055, tone(WOOD_DARK), 5);
  for (let i = 0; i < 6; i++) {
    const x = -0.7 + i * 0.28 + jit(0.06);
    mm.strut([x, 0.4, jit(0.1)], [x + jit(0.3), 0.75 + rng() * 0.3, (i % 2 ? 1 : -1) * (0.35 + rng() * 0.4)],
      0.035, tone(WOOD, 1, 0.2), 4);
  }
  chimney(c, -0.62, -0.62, 6);
  rubble(0.7, 0.8, 0.35, 4, 0.12);
}

// Half a hut left: a back wall and one side with the roof slumped down on it.
function leanTo(c) {
  const { mm, tone, jit, rubble } = c;
  footing(c, false);
  mm.box({ x: 0, y: 0.32, z: -D / 2 + 0.02, w: W, h: 1.0, d: 0.12, color: tone(PLASTER) });
  mm.box({ x: -W / 2 + 0.02, y: 0.32, z: 0, w: 0.12, h: 0.78, d: D, color: tone(PLASTER, 0.97) });
  // The post line that still stands, framing the open side.
  for (const [x, z, h] of [[-W / 2, -D / 2, 1.2], [W / 2, -D / 2, 1.15], [-W / 2, D / 2, 0.9], [0.3, D / 2, 0.55]]) {
    mm.box({ x, y: 0.3, z, w: 0.13, h, d: 0.13, rz: jit(0.04), color: tone(WOOD) });
  }
  // Roof slab, sagging from the back wall down to the ground in front.
  const run = D * 0.95;
  const drop = 1.2;
  const ang = Math.atan2(drop, run);
  for (let i = 0; i < 7; i++) {
    const x = -W / 2 + (i + 0.5) / 7 * W;
    if (i === 5) continue;
    mm.box({ x, cy: 0.35 + drop / 2, z: -D / 2 + run / 2 + 0.05 + jit(0.03),
      w: W / 7 + 0.03, h: 0.1, d: Math.hypot(run, drop) + jit(0.06), rx: ang * 0.92,
      color: tone(THATCH, 0.95, 0.2) });
  }
  for (let i = 0; i <= 4; i++) {
    const x = -W / 2 + i / 4 * W;
    mm.strut([x, 1.55, -D / 2], [x, 0.4, D / 2 - 0.1], 0.04, tone(WOOD_DARK), 4);
  }
  mm.box({ x: 0.3, y: 0.32, z: D / 2 - 0.02, w: 0.5, h: 0.04, d: 0.12, color: tone(WOOD) });
  mm.box({ x: -0.1, y: 0.32, z: -D / 2 + 0.1, w: 0.45, h: 0.7, d: 0.03, color: tone(VOID) });
  rubble(0.6, 0.6, 0.4, 5, 0.13);
  mm.strut([0.5, 0.06, 0.95], [1.2, 0.26, 0.1], 0.05, tone(WOOD_DARK), 5);
}

// Razed to the footing: a stone ring, chimney stump, door step, a barrel.
function razed(c) {
  const { mm, tone, stone, block, jit, rng, rubble } = c;
  for (const s of [-1, 1]) {
    c.wall(0, s * D / 2, W + 0.14, 0.24, 2, 0.17, 0.34, () => (rng() < 0.75 ? 1 : 0.2));
    for (let z = -D / 2 + 0.2; z < D / 2 - 0.1; z += 0.3) {
      if (rng() < 0.8) block(s * W / 2, 0, z, 0.24, 0.16, 0.28);
      if (rng() < 0.5) block(s * W / 2, 0.17, z, 0.24, 0.15, 0.28);
    }
  }
  mm.box({ x: 0, y: 0.15, z: 0, w: W - 0.3, h: 0.02, d: D - 0.3, color: tone(ASH, 0.8, 0.15) });
  block(0.0, 0, D / 2 + 0.22, 0.6, 0.12, 0.34, { k: 1.05 });
  // Hearth: chimney and a blackened firebox.
  chimney(c, -0.62, -0.62, 5);
  c.jagged(-0.62, 0.32 + 5 * 0.24, -0.62, 0.2, 3);
  mm.box({ x: -0.62, y: 0.32, z: -0.4, w: 0.3, h: 0.3, d: 0.04, color: tone(VOID) });
  // Snapped posts.
  for (const [x, z] of [[W / 2, -D / 2], [-W / 2, D / 2], [W / 2, D / 2]]) {
    mm.strut([x, 0.15, z], [x + jit(0.05), 0.35 + rng() * 0.5, z + jit(0.05)], 0.065, tone(WOOD_DARK), 5, 0.045);
  }
  // Barrel left standing by the door, one stave-ring gone.
  const bx = 0.78;
  const bz = 0.95;
  mm.cyl({ x: bx, z: bz, y: 0, r: 0.2, r2: 0.2, h: 0.55, seg: 10, color: tone(WOOD, 1, 0.2) });
  mm.cyl({ x: bx, z: bz, y: 0.2, r: 0.235, r2: 0.235, h: 0.1, seg: 10, color: tone(WOOD, 1.1, 0.1) });
  mm.torus({ x: bx, y: 0.42, z: bz, R: 0.21, tube: 0.018, rx: Math.PI / 2, seg: 12, color: tone(IRON) });
  mm.cyl({ x: bx, z: bz, y: 0.55, r: 0.19, h: 0.015, seg: 10, color: tone(VOID) });
  // Stones of the wall that came down.
  rubble(0.0, 0.0, 0.55, 5, 0.13, 0.02);
  rubble(0.0, 0.0, 1.1, 6, 0.15);
  mm.rock({ x: -0.3, y: 0.1, z: 0.7, r: 0.12, sy: 0.7, color: stone(0.8) });
}

export const EXTRA_HUT_LOOKS = [burntShell, stoneCottage, fallenRoof, leanTo, razed];
