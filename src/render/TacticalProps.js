// ===== TacticalProps.js =====
// Things lying on the tactical table. `paintProps(id, ...)` sets out the props
// of one theme (mercenary, skeleton, goblin here; orc, dwarf, elf, troll in
// TacticalProps2.js). The light source (candle, brazier, lamp) sits at the
// `bl` slot, where TacticalBackdrop puts the glow. Render only.
import { prop, slots, drawSkull, drawBone, skullPile } from './TacticalDraw.js';
import { paintOrc, paintDwarf, paintElf, paintTroll } from './TacticalProps2.js';

export function paintProps(id, g, W, H, u, rnd) {
  const s = slots(W, H, u);
  const fn = { mercenary, skeleton, goblin, orc: paintOrc, dwarf: paintDwarf, elf: paintElf, troll: paintTroll }[id] || mercenary;
  fn(g, W, H, u, rnd, s);
}

// --- shared pieces -----------------------------------------------------------

export function round(g, x, y, r, c0, c1, c2) {
  const gr = g.createRadialGradient(x - r * 0.35, y - r * 0.35, r * 0.1, x, y, r);
  gr.addColorStop(0, c0); gr.addColorStop(0.5, c1); gr.addColorStop(1, c2);
  g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
}

// Team marker pebbles: two red near the left, two blue near the right.
export function markers(g, u, s, red, blue, draw) {
  const spots = [[red, s.ml.x, s.ml.y], [red, s.ml.x + u * 0.03, s.ml.y + u * 0.04],
    [blue, s.mr.x, s.mr.y], [blue, s.mr.x - u * 0.025, s.mr.y + u * 0.04]];
  for (const [c, x, y] of spots) prop(g, u, () => draw(x, y, c));
}

// Crumpled note / map scrap with scribbles.
export function note(g, u, x, y, rnd, paper, ink, rot = -0.3) {
  prop(g, u, () => {
    g.save(); g.translate(x, y); g.rotate(rot);
    const sz = u * 0.07;
    g.fillStyle = paper;
    g.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2, r = sz * (0.8 + rnd() * 0.35);
      const px = Math.cos(a) * r * 1.2, py = Math.sin(a) * r;
      if (i === 0) g.moveTo(px, py); else g.lineTo(px, py);
    }
    g.closePath(); g.fill();
    g.strokeStyle = 'rgba(70,55,30,0.35)'; g.lineWidth = 1;
    for (let i = 0; i < 6; i++) {
      g.beginPath(); g.moveTo((rnd() - 0.5) * sz * 2, (rnd() - 0.5) * sz * 1.6); g.lineTo((rnd() - 0.5) * sz * 2, (rnd() - 0.5) * sz * 1.6); g.stroke();
    }
    g.strokeStyle = ink; g.lineWidth = 1.3;
    for (let i = 0; i < 4; i++) {
      const yy = -sz * 0.4 + i * sz * 0.22;
      g.beginPath(); g.moveTo(-sz * 0.7, yy);
      for (let px = -sz * 0.7; px < sz * 0.6 - i * sz * 0.2; px += sz * 0.1) g.lineTo(px, yy + Math.sin(px * 0.7) * 1.6);
      g.stroke();
    }
    g.restore();
  });
}

// Straight blade, hilt at the origin pointing back; used by dagger-like props.
export function blade(g, u, x, y, rot, len, wid, steel, guard, grip) {
  prop(g, u, () => {
    g.save(); g.translate(x, y); g.rotate(rot);
    const bl = g.createLinearGradient(0, -wid, 0, wid);
    bl.addColorStop(0, steel[0]); bl.addColorStop(0.5, steel[1]); bl.addColorStop(1, steel[2]);
    g.fillStyle = bl;
    g.beginPath(); g.moveTo(0, -wid); g.lineTo(len * 0.85, -wid * 0.9); g.lineTo(len, 0); g.lineTo(len * 0.85, wid * 0.9); g.lineTo(0, wid); g.closePath(); g.fill();
    g.strokeStyle = 'rgba(0,0,0,0.5)'; g.lineWidth = 1; g.beginPath(); g.moveTo(0, 0); g.lineTo(len * 0.95, 0); g.stroke();
    g.fillStyle = guard; g.fillRect(-u * 0.008, -u * 0.036, u * 0.012, u * 0.072);
    g.fillStyle = grip; g.fillRect(-u * 0.07, -u * 0.012, u * 0.062, u * 0.024);
    g.fillStyle = guard; g.beginPath(); g.arc(-u * 0.075, 0, u * 0.014, 0, Math.PI * 2); g.fill();
    g.restore();
  });
}

// Brass dish, candle with a wax pool, and a wick. wax = [pool, candle] colours.
export function candleOn(g, u, x, y, wax = ['#d9cfae', '#efe6c8'], dish = true) {
  if (dish) {
    prop(g, u, () => {
      const R = u * 0.058;
      round(g, x, y, R, '#e8c978', '#a07a2c', '#4b3510');
      g.strokeStyle = 'rgba(40,26,6,0.8)'; g.lineWidth = 2;
      g.beginPath(); g.arc(x, y, R * 0.8, 0, Math.PI * 2); g.stroke();
    });
  }
  g.fillStyle = wax[0];
  g.beginPath();
  for (let i = 0; i <= 24; i++) {
    const a = (i / 24) * Math.PI * 2, r = u * (0.036 + (i % 3) * 0.004);
    const px = x + Math.cos(a) * r, py = y + Math.sin(a) * r;
    if (i === 0) g.moveTo(px, py); else g.lineTo(px, py);
  }
  g.fill();
  g.fillStyle = wax[1]; g.beginPath(); g.arc(x, y, u * 0.024, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#2a2018'; g.beginPath(); g.arc(x, y, u * 0.004, 0, Math.PI * 2); g.fill();
}

// --- mercenary ---------------------------------------------------------------

function mercenary(g, W, H, u, rnd, s) {
  candleOn(g, u, s.bl.x, s.bl.y);
  const ix = s.br.x, iy = s.br.y;
  prop(g, u, () => {
    const r = u * 0.032;
    round(g, ix, iy, r, '#5a5f6e', '#1d2028', '#0a0b10');
    g.fillStyle = '#05060a'; g.beginPath(); g.arc(ix, iy, r * 0.55, 0, Math.PI * 2); g.fill();
    g.fillStyle = 'rgba(255,255,255,0.35)'; g.beginPath(); g.ellipse(ix - r * 0.45, iy - r * 0.5, r * 0.18, r * 0.1, -0.7, 0, Math.PI * 2); g.fill();
  });
  prop(g, u, () => {
    g.save(); g.translate(ix - u * 0.06, iy + u * 0.05); g.rotate(-0.55);
    const L = u * 0.16;
    g.fillStyle = '#e9e2d0';
    g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(L * 0.5, -u * 0.03, L, 0); g.quadraticCurveTo(L * 0.5, u * 0.018, 0, 0); g.fill();
    g.strokeStyle = 'rgba(80,70,50,0.5)'; g.lineWidth = 1;
    for (let i = 1; i < 14; i++) { const x = (L * i) / 14; g.beginPath(); g.moveTo(x, 0); g.lineTo(x + L * 0.04, -u * 0.012); g.stroke(); }
    g.strokeStyle = '#b9b09a'; g.lineWidth = 2.2;
    g.beginPath(); g.moveTo(-u * 0.03, 0); g.lineTo(L, 0); g.stroke();
    g.restore();
  });
  blade(g, u, s.tr.x, s.tr.y, 2.45, u * 0.2, u * 0.017, ['#e6e9ee', '#8d939c', '#4d535c'], '#8a6a2a', '#3a2412');
  markers(g, u, s, '#8a2e2a', '#2e4c8a', (x, y, c) => {
    const r = u * 0.018;
    round(g, x, y, r, '#e8e2d4', c, '#14100c');
  });
  note(g, u, s.tl.x, s.tl.y, rnd, '#d8ccaa', 'rgba(30,22,40,0.7)');
}

// --- skeleton ----------------------------------------------------------------

function skeleton(g, W, H, u, rnd, s) {
  // Candle burning on a skull.
  prop(g, u, () => drawSkull(g, s.bl.x, s.bl.y + u * 0.02, u * 0.06, 0.15, [214, 210, 190]));
  candleOn(g, u, s.bl.x, s.bl.y - u * 0.045, ['#b9c4b0', '#d6ded0'], false);
  // Bones and skulls.
  drawBone(g, s.br.x - u * 0.02, s.br.y, u * 0.2, -0.5);
  drawBone(g, s.br.x - u * 0.02, s.br.y, u * 0.2, 0.55);
  prop(g, u, () => drawSkull(g, s.br.x - u * 0.12, s.br.y - u * 0.08, u * 0.026, -0.4, [200, 196, 176]));
  skullPile(g, u, s.mr.x, s.mr.y, 3, u * 0.03, rnd, [196, 192, 172]);
  // Ritual dagger with a curved bone-white blade.
  prop(g, u, () => {
    g.save(); g.translate(s.tr.x, s.tr.y); g.rotate(2.45);
    const L = u * 0.19;
    g.fillStyle = '#d8d6c8';
    g.beginPath(); g.moveTo(0, -u * 0.012); g.quadraticCurveTo(L * 0.7, -u * 0.03, L, u * 0.012); g.quadraticCurveTo(L * 0.6, u * 0.012, 0, u * 0.012); g.closePath(); g.fill();
    g.fillStyle = '#2a2d32'; g.fillRect(-u * 0.06, -u * 0.012, u * 0.06, u * 0.024);
    g.fillStyle = 'rgb(90,230,160)'; g.beginPath(); g.arc(-u * 0.065, 0, u * 0.01, 0, Math.PI * 2); g.fill();
    g.restore();
  });
  // Green potion vials.
  for (const [dx, dy] of [[-0.03, 0], [0.005, 0.03]]) {
    prop(g, u, () => {
      const x = s.ml.x + u * dx, y = s.ml.y + u * dy;
      round(g, x, y, u * 0.016, 'rgba(200,255,225,0.95)', 'rgb(40,170,110)', 'rgb(10,50,35)');
      g.fillStyle = '#3a3128'; g.beginPath(); g.arc(x, y, u * 0.006, 0, Math.PI * 2); g.fill();
    });
  }
  // Burnt-edged scroll.
  note(g, u, s.tl.x, s.tl.y, rnd, '#cfc9ae', 'rgba(20,60,40,0.75)', -0.25);
  drawBone(g, s.tl.x + u * 0.11, s.tl.y + u * 0.03, u * 0.09, 0.9);
}

// --- goblin ------------------------------------------------------------------

function goblin(g, W, H, u, rnd, s) {
  // Candle stub dripping over a skull.
  prop(g, u, () => drawSkull(g, s.bl.x, s.bl.y + u * 0.025, u * 0.056, -0.2, [208, 196, 160]));
  candleOn(g, u, s.bl.x, s.bl.y - u * 0.04, ['#c8b878', '#e4d6a0'], false);
  // Heaps of skulls and bones.
  skullPile(g, u, s.br.x - u * 0.03, s.br.y - u * 0.01, 7, u * 0.07, rnd, [212, 200, 164]);
  drawBone(g, s.br.x - u * 0.14, s.br.y + u * 0.05, u * 0.12, 0.3);
  skullPile(g, u, s.tr.x + u * 0.02, s.tr.y + u * 0.02, 5, u * 0.05, rnd, [205, 192, 158]);
  skullPile(g, u, s.tl.x + u * 0.12, s.tl.y + u * 0.06, 3, u * 0.03, rnd, [205, 192, 158]);
  // Crooked rusty knife.
  blade(g, u, s.ml.x - u * 0.04, s.ml.y + u * 0.09, -0.6, u * 0.15, u * 0.015, ['#9a8466', '#6b5a42', '#3b2e20'], '#4a3a24', '#2a1e12');
  // Painted skull markers: small skulls daubed in team paint.
  const paint = [[s.ml.x, s.ml.y, [200, 70, 60]], [s.ml.x + u * 0.03, s.ml.y + u * 0.04, [200, 70, 60]],
    [s.mr.x, s.mr.y, [70, 110, 200]], [s.mr.x - u * 0.025, s.mr.y + u * 0.04, [70, 110, 200]]];
  for (const [x, y, c] of paint) prop(g, u, () => drawSkull(g, x, y, u * 0.015, rnd() - 0.5, c));
  note(g, u, s.tl.x, s.tl.y, rnd, '#b9aa7c', 'rgba(60,20,10,0.8)', 0.4);
  // Scattered teeth.
  g.fillStyle = '#e8e0c4';
  for (let i = 0; i < 14; i++) {
    const x = s.tl.x + u * 0.2 + rnd() * u * 0.2, y = s.tl.y + rnd() * u * 0.1;
    g.beginPath(); g.ellipse(x, y, u * 0.004, u * 0.007, rnd() * 3, 0, Math.PI * 2); g.fill();
  }
}

