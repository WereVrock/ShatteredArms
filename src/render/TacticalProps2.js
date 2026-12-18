// ===== TacticalProps2.js =====
// Table props of the orc, dwarf, elf and troll tents (see TacticalProps.js
// for the dispatcher and the shared pieces). Render only.
import { prop, drawSkull, drawBone, skullPile, drawLeaf, drawEmbers } from './TacticalDraw.js';
import { round, markers, note, blade } from './TacticalProps.js';

// Curved tusk lying flat; col = paint band colour or null.
function tusk(g, u, x, y, rot, col) {
  prop(g, u, () => {
    g.save(); g.translate(x, y); g.rotate(rot);
    g.strokeStyle = '#ece4cc'; g.lineWidth = u * 0.012; g.lineCap = 'round';
    g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(u * 0.03, -u * 0.035, u * 0.07, -u * 0.02); g.stroke();
    if (col) { g.strokeStyle = col; g.lineWidth = u * 0.013; g.beginPath(); g.moveTo(u * 0.005, -u * 0.004); g.quadraticCurveTo(u * 0.013, -u * 0.014, u * 0.02, -u * 0.019); g.stroke(); }
    g.restore();
  });
}

function skullWithTusks(g, u, x, y, r, rot) {
  prop(g, u, () => {
    drawSkull(g, x, y, r, rot, [214, 200, 170]);
    g.save(); g.translate(x, y); g.rotate(rot);
    g.strokeStyle = '#efe7cf'; g.lineWidth = r * 0.22; g.lineCap = 'round';
    for (const sd of [-1, 1]) { g.beginPath(); g.moveTo(sd * r * 0.4, r * 0.85); g.quadraticCurveTo(sd * r * 0.85, r * 0.75, sd * r * 0.8, r * 0.1); g.stroke(); }
    g.restore();
  });
}

// --- orc ---------------------------------------------------------------------

export function paintOrc(g, W, H, u, rnd, s) {
  // Iron brazier with spikes and a bed of coals.
  const { x, y } = s.bl;
  prop(g, u, () => {
    g.fillStyle = '#34312f';
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      g.beginPath(); g.moveTo(x + Math.cos(a - 0.14) * u * 0.07, y + Math.sin(a - 0.14) * u * 0.07);
      g.lineTo(x + Math.cos(a) * u * 0.1, y + Math.sin(a) * u * 0.1);
      g.lineTo(x + Math.cos(a + 0.14) * u * 0.07, y + Math.sin(a + 0.14) * u * 0.07); g.fill();
    }
    round(g, x, y, u * 0.075, '#77736d', '#3a3735', '#141211');
  });
  g.fillStyle = '#1a0a06'; g.beginPath(); g.arc(x, y, u * 0.055, 0, Math.PI * 2); g.fill();
  drawEmbers(g, x, y, u * 0.05, rnd);
  // Trophies, tankard.
  skullWithTusks(g, u, s.br.x - u * 0.12, s.br.y - u * 0.05, u * 0.032, 0.3);
  skullWithTusks(g, u, s.br.x - u * 0.05, s.br.y - u * 0.1, u * 0.026, -0.4);
  drawBone(g, s.br.x - u * 0.09, s.br.y + u * 0.05, u * 0.13, 0.2);
  prop(g, u, () => {
    round(g, s.br.x + u * 0.02, s.br.y + u * 0.02, u * 0.032, '#d8cfae', '#a69a76', '#4d4630');
    g.fillStyle = '#4a2410'; g.beginPath(); g.arc(s.br.x + u * 0.02, s.br.y + u * 0.02, u * 0.024, 0, Math.PI * 2); g.fill();
  });
  // Big axe.
  prop(g, u, () => {
    g.save(); g.translate(s.tr.x, s.tr.y); g.rotate(2.5);
    g.fillStyle = '#4a2f1a'; g.fillRect(-u * 0.12, -u * 0.007, u * 0.28, u * 0.014);
    const bl = g.createLinearGradient(0, -u * 0.05, 0, u * 0.05);
    bl.addColorStop(0, '#a6a39c'); bl.addColorStop(0.5, '#5d5b58'); bl.addColorStop(1, '#2a2928');
    g.fillStyle = bl;
    g.beginPath(); g.moveTo(u * 0.1, -u * 0.007);
    g.quadraticCurveTo(u * 0.11, -u * 0.06, u * 0.16, -u * 0.06); g.quadraticCurveTo(u * 0.15, 0, u * 0.16, u * 0.06);
    g.quadraticCurveTo(u * 0.11, u * 0.06, u * 0.1, u * 0.007); g.closePath(); g.fill();
    g.restore();
  });
  note(g, u, s.tl.x, s.tl.y, rnd, '#8b6a46', 'rgba(150,20,15,0.85)', 0.3);
  tusk(g, u, s.ml.x, s.ml.y, 0.2, '#b52e24'); tusk(g, u, s.ml.x + u * 0.01, s.ml.y + u * 0.05, 0.6, '#b52e24');
  tusk(g, u, s.mr.x - u * 0.05, s.mr.y, 2.9, '#2f4fb5'); tusk(g, u, s.mr.x - u * 0.04, s.mr.y + u * 0.05, 3.3, '#2f4fb5');
}

// --- dwarf -------------------------------------------------------------------

function hexagon(g, x, y, r, rot = 0) {
  g.beginPath();
  for (let i = 0; i < 6; i++) { const a = rot + (i / 6) * Math.PI * 2; g.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r); }
  g.closePath();
}

export function paintDwarf(g, W, H, u, rnd, s) {
  // Brass lantern: hex frame around amber glass, ring on top.
  const { x, y } = s.bl;
  prop(g, u, () => {
    g.fillStyle = '#7e5c1c'; hexagon(g, x, y, u * 0.065); g.fill();
    g.fillStyle = '#d9a43a'; hexagon(g, x, y, u * 0.055); g.fill();
    g.fillStyle = '#f7d88a'; hexagon(g, x, y, u * 0.04); g.fill();
    g.strokeStyle = '#6a4a14'; g.lineWidth = 2;
    for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * u * 0.06, y + Math.sin(a) * u * 0.06); g.stroke(); }
    g.beginPath(); g.arc(x, y, u * 0.012, 0, Math.PI * 2); g.stroke();
  });
  // Ale tankard (top view: stave barrel, iron hoops, foam) and gold coins.
  prop(g, u, () => {
    const tx = s.br.x - u * 0.03, ty = s.br.y;
    round(g, tx, ty, u * 0.036, '#a9783c', '#7a4f24', '#2e1c0c');
    g.strokeStyle = '#3a3a40'; g.lineWidth = u * 0.004;
    g.beginPath(); g.arc(tx, ty, u * 0.033, 0, Math.PI * 2); g.stroke();
    g.fillStyle = '#e9d9a0'; g.beginPath(); g.arc(tx, ty, u * 0.026, 0, Math.PI * 2); g.fill();
    g.fillStyle = 'rgba(255,255,255,0.7)';
    for (let i = 0; i < 6; i++) { g.beginPath(); g.arc(tx + (rnd() - 0.5) * u * 0.03, ty + (rnd() - 0.5) * u * 0.03, u * 0.005, 0, Math.PI * 2); g.fill(); }
    g.strokeStyle = '#7a4f24'; g.lineWidth = u * 0.008;
    g.beginPath(); g.arc(tx + u * 0.045, ty, u * 0.018, -1.3, 1.3); g.stroke();
  });
  for (let i = 0; i < 9; i++) {
    prop(g, u, () => {
      const cx = s.br.x - u * 0.11 + (rnd() - 0.5) * u * 0.06, cy = s.br.y + u * 0.06 + (rnd() - 0.5) * u * 0.04;
      round(g, cx, cy, u * 0.011, '#fff1a8', '#d9a82a', '#6a4a10');
    });
  }
  // Warhammer.
  prop(g, u, () => {
    g.save(); g.translate(s.tr.x, s.tr.y); g.rotate(2.4);
    g.fillStyle = '#5a3a1c'; g.fillRect(-u * 0.1, -u * 0.007, u * 0.26, u * 0.014);
    g.fillStyle = '#7b7d84'; g.fillRect(u * 0.12, -u * 0.03, u * 0.06, u * 0.06);
    g.fillStyle = '#a9acb4'; g.fillRect(u * 0.12, -u * 0.03, u * 0.06, u * 0.012);
    g.fillStyle = '#4c4e54'; g.beginPath(); g.moveTo(u * 0.12, -u * 0.012); g.lineTo(u * 0.07, 0); g.lineTo(u * 0.12, u * 0.012); g.fill();
    g.fillStyle = '#d4a63a'; g.fillRect(u * 0.115, -u * 0.033, u * 0.008, u * 0.066);
    g.restore();
  });
  // Rolled blueprint with a ruler.
  prop(g, u, () => {
    g.save(); g.translate(s.tl.x, s.tl.y); g.rotate(-0.25);
    const w = u * 0.15, h = u * 0.05;
    const gr = g.createLinearGradient(0, -h / 2, 0, h / 2);
    gr.addColorStop(0, '#e9dfc0'); gr.addColorStop(0.5, '#bba97c'); gr.addColorStop(1, '#6f6240');
    g.fillStyle = gr; g.fillRect(-w / 2, -h / 2, w, h);
    g.strokeStyle = 'rgba(40,90,160,0.8)'; g.lineWidth = 1.2;
    for (let i = 0; i < 5; i++) { g.beginPath(); g.moveTo(-w * 0.4 + i * w * 0.18, -h * 0.3); g.lineTo(-w * 0.35 + i * w * 0.18, h * 0.3); g.stroke(); }
    g.fillStyle = '#8a6a2a'; g.fillRect(-w / 2 - 3, -h / 2, 5, h); g.fillRect(w / 2 - 2, -h / 2, 5, h);
    g.fillStyle = '#a9855a'; g.fillRect(-w / 2, h * 0.9, w, h * 0.35);
    g.fillStyle = '#3a2a14';
    for (let i = 0; i < 14; i++) g.fillRect(-w / 2 + i * w / 14, h * 0.9, 1, h * (i % 2 ? 0.2 : 0.35));
    g.restore();
  });
  // Cut gems as team markers.
  markers(g, u, s, '#c8323a', '#3a64d6', (x, y, c) => {
    g.fillStyle = c; hexagon(g, x, y, u * 0.018, 0.3); g.fill();
    g.fillStyle = 'rgba(255,255,255,0.45)'; hexagon(g, x - u * 0.004, y - u * 0.004, u * 0.008, 0.3); g.fill();
    g.strokeStyle = 'rgba(0,0,0,0.6)'; g.lineWidth = 1; hexagon(g, x, y, u * 0.018, 0.3); g.stroke();
  });
}

// --- elf ---------------------------------------------------------------------

export function paintElf(g, W, H, u, rnd, s) {
  // Crystal lantern: glowing prism on a silver ring.
  const { x, y } = s.bl;
  prop(g, u, () => {
    round(g, x, y, u * 0.06, '#f1f3f6', '#b3b9c4', '#5c6270');
    const gr = g.createRadialGradient(x, y, 0, x, y, u * 0.045);
    gr.addColorStop(0, '#ffffff'); gr.addColorStop(0.5, '#a9ecff'); gr.addColorStop(1, '#4ba4c8');
    g.fillStyle = gr; hexagon(g, x, y, u * 0.045, 0.5); g.fill();
    g.strokeStyle = 'rgba(255,255,255,0.8)'; g.lineWidth = 1.2;
    for (let i = 0; i < 3; i++) { const a = 0.5 + (i / 3) * Math.PI; g.beginPath(); g.moveTo(x + Math.cos(a) * u * 0.045, y + Math.sin(a) * u * 0.045); g.lineTo(x - Math.cos(a) * u * 0.045, y - Math.sin(a) * u * 0.045); g.stroke(); }
  });
  // Silver goblet of wine.
  prop(g, u, () => {
    const gx = s.br.x - u * 0.02, gy = s.br.y;
    round(g, gx, gy, u * 0.032, '#ffffff', '#c3c8d0', '#6a7080');
    g.fillStyle = '#7a1630'; g.beginPath(); g.arc(gx, gy, u * 0.024, 0, Math.PI * 2); g.fill();
    g.fillStyle = 'rgba(255,255,255,0.4)'; g.beginPath(); g.ellipse(gx - u * 0.008, gy - u * 0.008, u * 0.008, u * 0.004, -0.7, 0, Math.PI * 2); g.fill();
  });
  // Slim leaf-bladed dagger.
  blade(g, u, s.tr.x, s.tr.y, 2.45, u * 0.2, u * 0.012, ['#ffffff', '#c9d0da', '#7a8494'], '#c9a74a', '#2f5a34');
  // Scroll tied with a green ribbon, leaf motif.
  prop(g, u, () => {
    g.save(); g.translate(s.tl.x, s.tl.y); g.rotate(-0.3);
    const w = u * 0.14, h = u * 0.045;
    const gr = g.createLinearGradient(0, -h / 2, 0, h / 2);
    gr.addColorStop(0, '#fbf6e4'); gr.addColorStop(0.5, '#d9d0b4'); gr.addColorStop(1, '#8e866a');
    g.fillStyle = gr; g.fillRect(-w / 2, -h / 2, w, h);
    g.fillStyle = '#4c8a50'; g.fillRect(-w * 0.1, -h / 2 - 2, w * 0.1, h + 4);
    drawLeaf(g, w * 0.12, 0, u * 0.03, 0.4, [84, 128, 70]);
    drawLeaf(g, -w * 0.38, 0, u * 0.03, 2.8, [84, 128, 70]);
    g.restore();
  });
  // Drifted leaves.
  for (let i = 0; i < 14; i++) {
    const nearBottom = i % 2 === 0;
    const x0 = nearBottom ? u * 0.06 + rnd() * W * 0.5 : W * 0.5 + rnd() * W * 0.45;
    const y0 = nearBottom ? H - u * 0.04 - rnd() * u * 0.12 : s.hb + u * 0.02 + rnd() * u * 0.14;
    prop(g, u, () => drawLeaf(g, x0, y0, u * (0.025 + rnd() * 0.02), rnd() * 6.28, rnd() < 0.3 ? [200, 160, 60] : [96 + rnd() * 30, 140, 70]));
  }
  // Faceted diamond crystals as markers.
  markers(g, u, s, '#d63a4a', '#3a7ad6', (x, y, c) => {
    g.save(); g.translate(x, y);
    g.fillStyle = c; g.beginPath(); g.moveTo(0, -u * 0.022); g.lineTo(u * 0.015, 0); g.lineTo(0, u * 0.022); g.lineTo(-u * 0.015, 0); g.closePath(); g.fill();
    g.fillStyle = 'rgba(255,255,255,0.55)'; g.beginPath(); g.moveTo(0, -u * 0.022); g.lineTo(u * 0.015, 0); g.lineTo(0, 0); g.closePath(); g.fill();
    g.restore();
  });
}

// --- troll -------------------------------------------------------------------

export function paintTroll(g, W, H, u, rnd, s) {
  // Fire pit: a ring of rough stones, charred logs, embers.
  const { x, y } = s.bl;
  g.fillStyle = '#100a06'; g.beginPath(); g.arc(x, y, u * 0.075, 0, Math.PI * 2); g.fill();
  for (let i = 0; i < 11; i++) {
    const a = (i / 11) * Math.PI * 2 + rnd() * 0.2;
    prop(g, u, () => round(g, x + Math.cos(a) * u * 0.08, y + Math.sin(a) * u * 0.08, u * (0.017 + rnd() * 0.01), '#9a9690', '#5b5853', '#1d1b19'));
  }
  g.strokeStyle = '#1c120a'; g.lineCap = 'round'; g.lineWidth = u * 0.014;
  g.beginPath(); g.moveTo(x - u * 0.05, y + u * 0.02); g.lineTo(x + u * 0.05, y - u * 0.02); g.stroke();
  g.beginPath(); g.moveTo(x - u * 0.03, y - u * 0.04); g.lineTo(x + u * 0.04, y + u * 0.04); g.stroke();
  g.lineCap = 'butt';
  drawEmbers(g, x, y, u * 0.06, rnd);
  // Heaps of skulls in every corner, and many loose ones.
  const tone = [214, 204, 176];
  skullPile(g, u, s.br.x - u * 0.06, s.br.y - u * 0.02, 14, u * 0.1, rnd, tone);
  prop(g, u, () => drawSkull(g, s.br.x - u * 0.2, s.br.y - u * 0.1, u * 0.05, -0.3, [190, 180, 154]));  // a giant's skull
  skullPile(g, u, s.tl.x + u * 0.06, s.tl.y + u * 0.02, 12, u * 0.09, rnd, tone);
  skullPile(g, u, s.tr.x + u * 0.04, s.tr.y + u * 0.08, 9, u * 0.07, rnd, tone);
  skullPile(g, u, s.ml.x - u * 0.1, s.ml.y + u * 0.14, 6, u * 0.05, rnd, tone);
  skullPile(g, u, s.mr.x + u * 0.07, s.mr.y - u * 0.14, 6, u * 0.05, rnd, tone);
  for (let i = 0; i < 16; i++) {
    const edge = rnd();
    const px = edge < 0.4 ? rnd() * W : (edge < 0.7 ? rnd() * u * 0.2 : W - rnd() * u * 0.2);
    const py = edge < 0.4 ? H - rnd() * u * 0.08 : s.hb + u * 0.04 + rnd() * (H - s.hb - u * 0.1);
    prop(g, u, () => drawSkull(g, px, py, u * (0.011 + rnd() * 0.012), rnd() * 6.28, tone.map((c) => c * (0.85 + rnd() * 0.2))));
  }
  for (let i = 0; i < 14; i++) {
    const side = i % 2 ? W - rnd() * u * 0.25 : rnd() * u * 0.25;
    drawBone(g, side, s.hb + u * 0.05 + rnd() * (H - s.hb - u * 0.1), u * (0.05 + rnd() * 0.07), rnd() * 3.14);
  }
  // Spiked bone club.
  prop(g, u, () => {
    g.save(); g.translate(s.tr.x - u * 0.08, s.tr.y - u * 0.02); g.rotate(2.3);
    g.fillStyle = '#6a4a2c';
    g.beginPath(); g.moveTo(-u * 0.08, -u * 0.007); g.lineTo(u * 0.1, -u * 0.02); g.lineTo(u * 0.17, -u * 0.035); g.lineTo(u * 0.19, 0);
    g.lineTo(u * 0.17, u * 0.035); g.lineTo(u * 0.1, u * 0.02); g.lineTo(-u * 0.08, u * 0.007); g.closePath(); g.fill();
    g.fillStyle = '#c8c3b0';
    for (let i = 0; i < 6; i++) { const cx = u * (0.1 + (i % 3) * 0.035), cy = (i < 3 ? -1 : 1) * u * 0.02; g.beginPath(); g.moveTo(cx - 3, cy); g.lineTo(cx, cy + (i < 3 ? -u * 0.02 : u * 0.02)); g.lineTo(cx + 3, cy); g.fill(); }
    g.restore();
  });
  // Big painted skulls as team markers.
  const paint = [[s.ml.x, s.ml.y, [200, 70, 60]], [s.ml.x + u * 0.04, s.ml.y + u * 0.045, [200, 70, 60]],
    [s.mr.x, s.mr.y, [70, 110, 200]], [s.mr.x - u * 0.04, s.mr.y + u * 0.045, [70, 110, 200]]];
  for (const [px, py, c] of paint) prop(g, u, () => drawSkull(g, px, py, u * 0.022, rnd() - 0.5, c));
  note(g, u, s.tl.x + u * 0.2, s.tl.y + u * 0.02, rnd, '#7a6446', 'rgba(150,20,15,0.8)', 0.5);
}
