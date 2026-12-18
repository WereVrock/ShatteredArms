// ===== TacticalSurfaces.js =====
// The big flat pictures behind the tactical map: table tops (wood planks,
// granite slabs, cave floor) and the wall band along the top edge (canvas,
// silk, hides, brick, rock, shroud). Every painter draws onto an offscreen
// canvas once. Render only.
import { rgb } from './TacticalDraw.js';

export function paintTable(g, W, H, rnd, look, opt, u) {
  if (opt.style === 'stone') paintStone(g, W, H, rnd, look, u);
  else if (opt.style === 'cave') paintCave(g, W, H, rnd, look, u);
  else paintWood(g, W, H, rnd, look, opt, u);
}

function paintWood(g, W, H, rnd, look, opt, u) {
  const wood = look.wood;
  const [t0, t1] = opt.tone || [0.86, 1.14];
  const ph = Math.max(opt.fine ? 56 : 70, H / (opt.fine ? 10 : 8));
  for (let y = 0; y < H + ph; y += ph) {
    // Scrap-wood tables get planks of wildly different colour.
    const tone = t0 + rnd() * (t1 - t0) + (opt.mismatch ? (rnd() - 0.5) * 0.3 : 0);
    g.fillStyle = rgb(wood, tone);
    g.fillRect(0, y, W, ph);
    const lines = opt.fine ? 60 : 38;
    for (let i = 0; i < lines; i++) {
      const gy = y + rnd() * ph;
      const amp = 1 + rnd() * 3, ph0 = rnd() * 6.28, fr = 0.004 + rnd() * 0.006;
      g.strokeStyle = rnd() < 0.6 ? rgb(wood, 0.55, 0.22) : rgb(wood, 1.5, 0.12);
      g.lineWidth = 0.6 + rnd() * (opt.fine ? 0.8 : 1.4);
      g.beginPath();
      for (let x = 0; x <= W; x += 40) {
        const yy = gy + Math.sin(x * fr + ph0) * amp;
        if (x === 0) g.moveTo(x, yy); else g.lineTo(x, yy);
      }
      g.stroke();
    }
    if (rnd() < 0.7) knot(g, wood, rnd() * W, y + ph * (0.25 + rnd() * 0.5), ph * (0.05 + rnd() * 0.05));
    g.fillStyle = 'rgba(0,0,0,0.55)'; g.fillRect(0, y, W, opt.rough ? 4 : 2.5);
    g.fillStyle = rgb(wood, 1.5, 0.18); g.fillRect(0, y + 2.5, W, 1.5);
    const joints = opt.mismatch ? 3 : 1;
    for (let j = 0; j < joints; j++) { g.fillStyle = 'rgba(0,0,0,0.5)'; g.fillRect(rnd() * W, y, 2.5, ph); }
  }
  if (opt.stains) {
    for (let i = 0; i < 16; i++) {
      const x = rnd() * W, y = rnd() * H, r = u * (0.02 + rnd() * 0.05);
      const gr = g.createRadialGradient(x, y, 0, x, y, r);
      const blood = opt.blood && rnd() < 0.45;
      gr.addColorStop(0, blood ? 'rgba(90,10,10,0.5)' : 'rgba(10,6,2,0.35)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
    }
  }
  if (opt.scars) {
    // Axe gouges.
    g.lineCap = 'round';
    for (let i = 0; i < 22; i++) {
      const x = rnd() * W, y = rnd() * H, L = u * (0.04 + rnd() * 0.09), a = -0.9 + rnd() * 0.5;
      g.strokeStyle = 'rgba(10,5,2,0.65)'; g.lineWidth = 1.5 + rnd() * 2;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * L, y + Math.sin(a) * L); g.stroke();
      g.strokeStyle = rgb(wood, 1.7, 0.3); g.lineWidth = 1;
      g.beginPath(); g.moveTo(x + 2, y + 2); g.lineTo(x + 2 + Math.cos(a) * L, y + 2 + Math.sin(a) * L); g.stroke();
    }
    g.lineCap = 'butt';
  }
  if (opt.vine) vineBorder(g, W, H, u, rnd);
  if (opt.webs) cobweb(g, W, H, u);
}

function knot(g, wood, kx, ky, kr) {
  for (let r = 4; r >= 1; r--) {
    g.strokeStyle = rgb(wood, 0.45 + r * 0.06, 0.45);
    g.lineWidth = 1.2;
    g.beginPath(); g.ellipse(kx, ky, kr * r * 0.9, kr * r * 0.45, 0, 0, Math.PI * 2); g.stroke();
  }
  g.fillStyle = rgb(wood, 0.32, 0.8);
  g.beginPath(); g.ellipse(kx, ky, kr * 0.7, kr * 0.35, 0, 0, Math.PI * 2); g.fill();
}

// Carved green-gold vine with leaves around the table's edge (elves).
function vineBorder(g, W, H, u, rnd) {
  const inset = u * 0.035;
  g.lineCap = 'round';
  const side = (x0, y0, x1, y1) => {
    const n = 26;
    g.strokeStyle = 'rgba(70,96,40,0.85)'; g.lineWidth = u * 0.004;
    g.beginPath();
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const x = x0 + (x1 - x0) * t, y = y0 + (y1 - y0) * t;
      const wob = Math.sin(t * 40) * u * 0.006;
      const px = x + (y1 - y0 === 0 ? 0 : wob), py = y + (x1 - x0 === 0 ? 0 : wob);
      if (i === 0) g.moveTo(px, py); else g.lineTo(px, py);
    }
    g.stroke();
    for (let i = 1; i < n; i++) {
      const t = i / n, x = x0 + (x1 - x0) * t, y = y0 + (y1 - y0) * t;
      const dir = i % 2 ? 1 : -1;
      const a = Math.atan2(y1 - y0, x1 - x0) + dir * (0.9 + rnd() * 0.3);
      g.fillStyle = rnd() < 0.2 ? 'rgba(206,176,80,0.9)' : 'rgba(96,130,56,0.9)';
      g.save(); g.translate(x, y); g.rotate(a);
      g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(u * 0.012, -u * 0.007, u * 0.026, 0); g.quadraticCurveTo(u * 0.012, u * 0.007, 0, 0); g.fill();
      g.restore();
    }
  };
  side(inset, inset, W - inset, inset);
  side(inset, H - inset, W - inset, H - inset);
  side(inset, inset, inset, H - inset);
  side(W - inset, inset, W - inset, H - inset);
  g.lineCap = 'butt';
}

// Dusty web spread over the bottom-right corner (skeletons).
function cobweb(g, W, H, u) {
  const cx = W, cy = H, R = u * 0.32;
  g.strokeStyle = 'rgba(230,230,235,0.28)'; g.lineWidth = 1;
  for (let i = 0; i < 7; i++) {
    const a = Math.PI + (i / 6) * (Math.PI / 2);
    g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + Math.cos(a) * R, cy + Math.sin(a) * R); g.stroke();
  }
  for (let r = 1; r <= 5; r++) {
    g.beginPath();
    for (let i = 0; i <= 6; i++) {
      const a = Math.PI + (i / 6) * (Math.PI / 2), rr = (R * r) / 5 * (i % 2 ? 0.92 : 1);
      const x = cx + Math.cos(a) * rr, y = cy + Math.sin(a) * rr;
      if (i === 0) g.moveTo(x, y); else g.quadraticCurveTo(cx + Math.cos(a - 0.13) * rr * 0.9, cy + Math.sin(a - 0.13) * rr * 0.9, x, y);
    }
    g.stroke();
  }
}

// Dwarf table: granite slabs with gold rune inlay round the edge.
function paintStone(g, W, H, rnd, look, u) {
  const base = look.wood;
  const sh = H / 5;
  for (let y = 0, row = 0; y < H + sh; y += sh, row++) {
    let x = -(row % 2) * (W / 8);
    while (x < W) {
      const sw = W / 4 + rnd() * W / 10;
      g.fillStyle = rgb(base, 0.85 + rnd() * 0.3);
      g.fillRect(x, y, sw, sh);
      x += sw;
      g.fillStyle = 'rgba(0,0,0,0.6)'; g.fillRect(x - 2.5, y, 2.5, sh);
    }
    g.fillStyle = 'rgba(0,0,0,0.6)'; g.fillRect(0, y, W, 3);
    g.fillStyle = 'rgba(255,255,255,0.08)'; g.fillRect(0, y + 3, W, 2);
  }
  // Granite speckle.
  for (let i = 0; i < Math.min(9000, W * H / 90); i++) {
    g.fillStyle = rnd() < 0.5 ? 'rgba(255,255,255,0.10)' : 'rgba(0,0,0,0.16)';
    g.fillRect(rnd() * W, rnd() * H, 1 + rnd() * 2, 1 + rnd() * 2);
  }
  // Hairline cracks.
  g.strokeStyle = 'rgba(0,0,0,0.3)'; g.lineWidth = 1;
  for (let i = 0; i < 8; i++) {
    let x = rnd() * W, y = rnd() * H;
    g.beginPath(); g.moveTo(x, y);
    for (let k = 0; k < 6; k++) { x += (rnd() - 0.5) * u * 0.08; y += (rnd() - 0.4) * u * 0.06; g.lineTo(x, y); }
    g.stroke();
  }
  // Gold rune band: a rectangle inset from the edge with small angular glyphs.
  const inset = u * 0.04;
  g.strokeStyle = 'rgba(214,170,70,0.85)'; g.lineWidth = u * 0.003;
  g.strokeRect(inset, inset, W - inset * 2, H - inset * 2);
  g.strokeRect(inset * 1.5, inset * 1.5, W - inset * 3, H - inset * 3);
  g.lineWidth = u * 0.0035; g.lineCap = 'round';
  const gl = u * 0.014;
  const glyph = (x, y, vert) => {
    g.beginPath();
    const k = rnd();
    if (vert) { g.moveTo(x, y - gl); g.lineTo(x, y + gl); } else { g.moveTo(x - gl, y); g.lineTo(x + gl, y); }
    const ox = vert ? gl * 0.7 : 0, oy = vert ? 0 : gl * 0.7;
    g.moveTo(x, y - (vert ? gl * (k - 0.5) : 0)); g.lineTo(x + ox * (k < 0.5 ? 1 : -1), y + oy * (k < 0.5 ? 1 : -1) + (vert ? gl * 0.4 : 0));
    g.stroke();
  };
  const gap = u * 0.032;
  g.strokeStyle = 'rgba(214,170,70,0.75)';
  for (let x = inset * 2.2; x < W - inset * 2; x += gap) { glyph(x, inset * 1.25, false); glyph(x, H - inset * 1.25, false); }
  for (let y = inset * 2.2; y < H - inset * 2; y += gap) { glyph(inset * 1.25, y, true); glyph(W - inset * 1.25, y, true); }
  g.lineCap = 'butt';
}

// Troll cave floor: dark rock, rubble, cracks, damp patches.
function paintCave(g, W, H, rnd, look, u) {
  const base = look.wood;
  g.fillStyle = rgb(base, 0.8); g.fillRect(0, 0, W, H);
  for (let i = 0; i < 90; i++) {
    const x = rnd() * W, y = rnd() * H, r = u * (0.05 + rnd() * 0.16);
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    const light = rnd() < 0.5;
    gr.addColorStop(0, light ? rgb(base, 1.35, 0.3) : 'rgba(0,0,0,0.3)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
  }
  g.strokeStyle = 'rgba(0,0,0,0.55)'; g.lineWidth = 2;
  for (let i = 0; i < 14; i++) {
    let x = rnd() * W, y = rnd() * H;
    g.beginPath(); g.moveTo(x, y);
    for (let k = 0; k < 8; k++) { x += (rnd() - 0.5) * u * 0.12; y += (rnd() - 0.5) * u * 0.12; g.lineTo(x, y); }
    g.stroke();
  }
  for (let i = 0; i < 160; i++) {
    const x = rnd() * W, y = rnd() * H, r = u * (0.004 + rnd() * 0.012);
    g.fillStyle = rgb(base, 0.6 + rnd() * 0.6);
    g.beginPath(); g.ellipse(x, y, r, r * 0.7, rnd() * 3, 0, Math.PI * 2); g.fill();
    g.fillStyle = 'rgba(0,0,0,0.35)';
    g.beginPath(); g.ellipse(x - r * 0.3, y + r * 0.4, r, r * 0.6, rnd() * 3, 0, Math.PI * 2); g.fill();
  }
}

// --- wall band ---------------------------------------------------------------

export function paintWall(g, W, H, rnd, look, style, hb) {
  g.save();
  g.beginPath(); g.rect(0, 0, W, hb); g.clip();
  const wall = look.wall;
  if (style === 'hide') hideWall(g, W, hb, rnd, wall);
  else if (style === 'brick') brickWall(g, W, hb, rnd, wall);
  else if (style === 'rock') rockWall(g, W, hb, rnd, wall);
  else if (style === 'shroud') shroudWall(g, W, hb, rnd, wall);
  else clothWall(g, W, hb, rnd, wall, style === 'silk');
  // Darker toward the ceiling.
  const top = g.createLinearGradient(0, 0, 0, hb);
  top.addColorStop(0, 'rgba(0,0,0,0.55)'); top.addColorStop(0.6, 'rgba(0,0,0,0.05)'); top.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = top; g.fillRect(0, 0, W, hb);
  g.restore();
  // The wall's shadow on the table.
  const sh = g.createLinearGradient(0, hb, 0, hb + hb * 0.8);
  sh.addColorStop(0, 'rgba(0,0,0,0.6)'); sh.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = sh; g.fillRect(0, hb, W, hb * 0.8);
}

function clothWall(g, W, hb, rnd, wall, silk) {
  const tile = document.createElement('canvas');
  tile.width = tile.height = 8;
  const t = tile.getContext('2d');
  for (let j = 0; j < 8; j += 2) {
    for (let i = 0; i < 8; i += 2) {
      t.fillStyle = ((i + j) / 2) % 2 === 0 ? 'rgba(255,255,255,0.07)' : 'rgba(0,0,0,0.09)';
      t.fillRect(i, j, 2, 2);
    }
  }
  const panels = Math.max(3, Math.round(W / (silk ? 520 : 360)));
  const pw = W / panels;
  for (let i = 0; i < panels; i++) {
    const x = i * pw;
    const gr = g.createLinearGradient(x, 0, x + pw, 0);
    const k = 0.94 + rnd() * 0.1;
    gr.addColorStop(0, rgb(wall, 0.62 * k)); gr.addColorStop(0.2, rgb(wall, 0.9 * k));
    gr.addColorStop(0.55, rgb(wall, 1.06 * k)); gr.addColorStop(1, rgb(wall, 0.6 * k));
    g.fillStyle = gr; g.fillRect(x, 0, pw + 1, hb);
    for (let f = 1; f < 4; f++) {
      const fx = x + pw * (f / 4) + (rnd() - 0.5) * pw * 0.08;
      const fg = g.createLinearGradient(fx - 14, 0, fx + 14, 0);
      fg.addColorStop(0, 'rgba(0,0,0,0)'); fg.addColorStop(0.5, silk ? 'rgba(60,70,90,0.14)' : 'rgba(0,0,0,0.16)'); fg.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = fg; g.fillRect(fx - 14, 0, 28, hb);
    }
    if (!silk) {
      g.strokeStyle = 'rgba(30,22,12,0.7)'; g.lineWidth = 1.5; g.setLineDash([5, 4]);
      g.beginPath(); g.moveTo(x + 1, 0); g.lineTo(x + 1, hb); g.stroke(); g.setLineDash([]);
    }
  }
  if (!silk) { g.fillStyle = g.createPattern(tile, 'repeat'); g.fillRect(0, 0, W, hb); }
  // Hem: stitched canvas, or a gold-trimmed silk edge.
  g.fillStyle = rgb(wall, silk ? 1.0 : 0.85); g.fillRect(0, hb - 9, W, 5);
  g.fillStyle = rgb(wall, 0.5); g.fillRect(0, hb - 4, W, 4);
  if (silk) { g.fillStyle = 'rgba(208,172,76,0.95)'; g.fillRect(0, hb - 9, W, 2.5); }
  else {
    g.strokeStyle = 'rgba(30,22,12,0.7)'; g.lineWidth = 1.5; g.setLineDash([6, 5]);
    g.beginPath(); g.moveTo(0, hb - 6.5); g.lineTo(W, hb - 6.5); g.stroke(); g.setLineDash([]);
  }
}

// Patchwork of stretched hides, laced together with thongs; fur on the hem.
function hideWall(g, W, hb, rnd, wall) {
  g.fillStyle = rgb(wall, 0.6); g.fillRect(0, 0, W, hb);
  const patch = Math.max(90, W / 9);
  for (let x = -patch * 0.3; x < W; x += patch * (0.7 + rnd() * 0.6)) {
    const w = patch * (0.8 + rnd() * 0.5);
    g.fillStyle = rgb(wall, 0.65 + rnd() * 0.65);
    g.beginPath();
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2;
      const px = x + w / 2 + Math.cos(a) * w * (0.5 + rnd() * 0.12), py = hb / 2 + Math.sin(a) * hb * (0.62 + rnd() * 0.12);
      if (i === 0) g.moveTo(px, py); else g.lineTo(px, py);
    }
    g.closePath(); g.fill();
    g.strokeStyle = 'rgba(15,8,4,0.8)'; g.lineWidth = 2; g.stroke();
    // Thong stitches across the seam.
    g.strokeStyle = 'rgba(210,190,150,0.6)'; g.lineWidth = 1.5;
    for (let s = 0; s < 4; s++) {
      const sy = hb * (0.15 + s * 0.22);
      g.beginPath(); g.moveTo(x + w * 0.96, sy - 4); g.lineTo(x + w * 1.04, sy + 4);
      g.moveTo(x + w * 0.96, sy + 4); g.lineTo(x + w * 1.04, sy - 4); g.stroke();
    }
  }
  // Fur / hair grain.
  g.strokeStyle = 'rgba(0,0,0,0.12)'; g.lineWidth = 1;
  for (let i = 0; i < W / 3; i++) {
    const x = rnd() * W, y = rnd() * hb;
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + (rnd() - 0.5) * 6, y + 6 + rnd() * 8); g.stroke();
  }
  // Ragged hem.
  g.fillStyle = rgb(wall, 0.45);
  g.beginPath(); g.moveTo(0, hb);
  for (let x = 0; x <= W; x += 14) g.lineTo(x, hb - 3 - rnd() * 11);
  g.lineTo(W, hb); g.closePath(); g.fill();
}

function brickWall(g, W, hb, rnd, wall) {
  g.fillStyle = 'rgba(0,0,0,0.9)'; g.fillRect(0, 0, W, hb);
  const bh = hb / 3;
  for (let r = 0; r < 3; r++) {
    let x = -(r % 2) * 40;
    while (x < W) {
      const bw = 70 + rnd() * 50;
      g.fillStyle = rgb(wall, 0.8 + rnd() * 0.4);
      g.fillRect(x + 2, r * bh + 2, bw - 4, bh - 4);
      g.fillStyle = 'rgba(255,255,255,0.07)'; g.fillRect(x + 2, r * bh + 2, bw - 4, 3);
      x += bw;
    }
  }
  // Iron band along the hem, studded.
  g.fillStyle = '#2b2a2e'; g.fillRect(0, hb - 10, W, 10);
  g.fillStyle = 'rgba(255,255,255,0.12)'; g.fillRect(0, hb - 10, W, 2);
  g.fillStyle = '#8a8890';
  for (let x = 12; x < W; x += 36) { g.beginPath(); g.arc(x, hb - 5, 2.2, 0, Math.PI * 2); g.fill(); }
}

// Cave ceiling: dark rock with stalactites over the table.
function rockWall(g, W, hb, rnd, wall) {
  g.fillStyle = rgb(wall, 0.9); g.fillRect(0, 0, W, hb);
  for (let i = 0; i < 40; i++) {
    const x = rnd() * W, y = rnd() * hb, r = hb * (0.3 + rnd() * 0.6);
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, rnd() < 0.5 ? rgb(wall, 1.7, 0.3) : 'rgba(0,0,0,0.35)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
  }
  g.strokeStyle = 'rgba(0,0,0,0.6)'; g.lineWidth = 1.5;
  for (let i = 0; i < W / 90; i++) {
    let x = rnd() * W, y = 0;
    g.beginPath(); g.moveTo(x, y);
    for (let k = 0; k < 4; k++) { x += (rnd() - 0.5) * 24; y += hb / 4; g.lineTo(x, y); }
    g.stroke();
  }
  for (let x = 0; x < W; x += 20 + rnd() * 30) {
    const w = 12 + rnd() * 18, len = hb * (0.18 + rnd() * 0.5);
    g.fillStyle = rgb(wall, 0.8 + rnd() * 0.4);
    g.beginPath(); g.moveTo(x, hb - 8); g.lineTo(x + w, hb - 8); g.lineTo(x + w / 2, hb - 8 + len * 0.1); g.closePath(); g.fill();
    g.beginPath(); g.moveTo(x, hb - len); g.lineTo(x + w, hb - len); g.lineTo(x + w / 2, hb); g.closePath(); g.fill();
  }
}

// Black funeral cloth hanging in torn strips; faint green mould.
function shroudWall(g, W, hb, rnd, wall) {
  g.fillStyle = rgb(wall, 0.55); g.fillRect(0, 0, W, hb);
  for (let x = 0; x < W; x += 26) {
    const w = 24 + rnd() * 8;
    const gr = g.createLinearGradient(x, 0, x + w, 0);
    gr.addColorStop(0, rgb(wall, 0.5)); gr.addColorStop(0.5, rgb(wall, 1.0 + rnd() * 0.25)); gr.addColorStop(1, rgb(wall, 0.45));
    g.fillStyle = gr;
    const len = hb * (0.8 + rnd() * 0.3);
    g.beginPath(); g.moveTo(x, 0); g.lineTo(x + w, 0); g.lineTo(x + w, len);
    g.lineTo(x + w * 0.7, len - 6 - rnd() * 10); g.lineTo(x + w * 0.4, len + 3); g.lineTo(x, len - 4 - rnd() * 8); g.closePath(); g.fill();
  }
  for (let i = 0; i < 40; i++) {
    const x = rnd() * W, y = rnd() * hb, r = 6 + rnd() * 18;
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, 'rgba(40,110,80,0.22)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
  }
  g.fillStyle = 'rgba(0,0,0,0.85)';
  for (let i = 0; i < W / 70; i++) { g.beginPath(); g.ellipse(rnd() * W, rnd() * hb * 0.8, 3 + rnd() * 6, 2 + rnd() * 5, rnd() * 3, 0, Math.PI * 2); g.fill(); }
}

// --- ground under the table ----------------------------------------------------

// The battlefield's own ground, seen outside the table: `col` is the map's
// ground colour, given a mottled look with scattered tufts and pebbles.
export function paintFloor(g, C, rnd, col, u) {
  g.fillStyle = rgb(col, 0.85); g.fillRect(0, 0, C, C);
  for (let i = 0; i < 260; i++) {
    const x = rnd() * C, y = rnd() * C, r = u * (0.05 + rnd() * 0.16);
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, rnd() < 0.5 ? rgb(col, 1.25, 0.28) : 'rgba(0,0,0,0.26)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
  }
  g.lineCap = 'round';
  const tuft = Math.max(3, u * 0.006);
  for (let i = 0; i < 14000; i++) {
    const x = rnd() * C, y = rnd() * C;
    g.strokeStyle = rnd() < 0.5 ? rgb(col, 0.6, 0.55) : rgb(col, 1.35, 0.4);
    g.lineWidth = 1 + rnd() * 1.5;
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + (rnd() - 0.5) * tuft, y - tuft * (0.5 + rnd())); g.stroke();
  }
  g.lineCap = 'butt';
  for (let i = 0; i < 500; i++) {
    const x = rnd() * C, y = rnd() * C, r = u * (0.002 + rnd() * 0.005);
    g.fillStyle = rgb(col, 0.5 + rnd() * 0.5, 0.6);
    g.beginPath(); g.ellipse(x, y, r, r * 0.7, rnd() * 3, 0, Math.PI * 2); g.fill();
  }
}
