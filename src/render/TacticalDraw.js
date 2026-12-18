// ===== TacticalDraw.js =====
// Small canvas helpers shared by the tactical-map backdrop files: colours, a
// seeded random, prop shadows and the bone / skull / leaf shapes. Render only.

export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hashOf(s) {
  let h = 7;
  for (const ch of String(s)) h = (h * 31 + ch.charCodeAt(0)) | 0;
  return h;
}

const clamp = (v) => Math.max(0, Math.min(255, v)) | 0;
// [r,g,b] (0-255), brightness k, alpha a -> css colour.
export const rgb = (c, k = 1, a = 1) => `rgba(${clamp(c[0] * k)},${clamp(c[1] * k)},${clamp(c[2] * k)},${a})`;

// Every prop casts a shadow away from the light (up and to the right).
export function prop(g, u, fn) {
  g.save();
  g.shadowColor = 'rgba(0,0,0,0.6)';
  g.shadowBlur = u * 0.012;
  g.shadowOffsetX = u * 0.008;
  g.shadowOffsetY = -u * 0.008;
  fn();
  g.restore();
}

// Fixed places round the edge of the table (W x H pixels, origin top-left)
// where props lie; the map covers the middle, so nothing important goes there.
export function slots(W, H, u) {
  const hb = 0;
  return {
    hb,
    bl: { x: u * 0.17, y: H - u * 0.14 },
    br: { x: W - u * 0.15, y: H - u * 0.13 },
    tl: { x: u * 0.13, y: hb + u * 0.1 },
    tr: { x: W - u * 0.2, y: hb + u * 0.1 },
    ml: { x: u * 0.22, y: H * 0.58 },
    mr: { x: W - u * 0.2, y: H * 0.5 },
  };
}

// Skull seen from the front. r = cranium radius.
export function drawSkull(g, x, y, r, rot = 0, tone = [222, 214, 190]) {
  g.save();
  g.translate(x, y); g.rotate(rot);
  const bg = g.createRadialGradient(-r * 0.3, -r * 0.5, r * 0.1, 0, -r * 0.1, r * 1.1);
  bg.addColorStop(0, rgb(tone, 1.12)); bg.addColorStop(0.7, rgb(tone, 0.88)); bg.addColorStop(1, rgb(tone, 0.5));
  g.fillStyle = bg;
  g.beginPath(); g.ellipse(0, -r * 0.15, r * 0.95, r * 0.88, 0, 0, Math.PI * 2); g.fill();
  // Jaw and teeth.
  g.beginPath();
  g.moveTo(-r * 0.55, r * 0.45); g.lineTo(-r * 0.42, r * 1.0); g.lineTo(r * 0.42, r * 1.0); g.lineTo(r * 0.55, r * 0.45); g.closePath();
  g.fillStyle = rgb(tone, 0.8); g.fill();
  g.strokeStyle = rgb(tone, 0.3, 0.9); g.lineWidth = Math.max(1, r * 0.06);
  for (let i = -2; i <= 2; i++) { g.beginPath(); g.moveTo(i * r * 0.17, r * 0.62); g.lineTo(i * r * 0.17, r * 0.98); g.stroke(); }
  // Eye sockets, nose, temple crack.
  g.fillStyle = '#17110c';
  g.beginPath(); g.ellipse(-r * 0.36, -r * 0.12, r * 0.26, r * 0.3, 0.15, 0, Math.PI * 2); g.fill();
  g.beginPath(); g.ellipse(r * 0.36, -r * 0.12, r * 0.26, r * 0.3, -0.15, 0, Math.PI * 2); g.fill();
  g.beginPath(); g.moveTo(0, r * 0.12); g.lineTo(-r * 0.1, r * 0.42); g.lineTo(r * 0.1, r * 0.42); g.closePath(); g.fill();
  g.strokeStyle = 'rgba(40,30,20,0.55)'; g.lineWidth = Math.max(1, r * 0.05);
  g.beginPath(); g.moveTo(r * 0.3, -r * 0.8); g.lineTo(r * 0.15, -r * 0.55); g.lineTo(r * 0.28, -r * 0.35); g.stroke();
  g.restore();
}

// Long bone with two knobs on each end. len = shaft length.
export function drawBone(g, x, y, len, rot = 0, tone = [226, 218, 196]) {
  g.save();
  g.translate(x, y); g.rotate(rot);
  const w = len * 0.07;
  g.fillStyle = rgb(tone);
  g.fillRect(-len / 2, -w / 2, len, w);
  for (const s of [-1, 1]) {
    g.beginPath(); g.arc(s * len / 2, -w * 0.7, w * 0.95, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.arc(s * len / 2, w * 0.7, w * 0.95, 0, Math.PI * 2); g.fill();
  }
  g.fillStyle = 'rgba(0,0,0,0.18)';
  g.fillRect(-len / 2, w * 0.1, len, w * 0.4);
  g.restore();
}

// A heap of skulls: drawn top-to-bottom so the lower ones overlap the upper.
export function skullPile(g, u, cx, cy, n, spread, rnd, tone) {
  const items = [];
  for (let i = 0; i < n; i++) {
    items.push({
      x: cx + (rnd() - 0.5) * spread * 2,
      y: cy + (rnd() - 0.5) * spread * 1.2,
      r: u * (0.016 + rnd() * 0.012),
      rot: (rnd() - 0.5) * 2.4,
    });
  }
  items.sort((p, q) => p.y - q.y);
  for (const s of items) prop(g, u, () => drawSkull(g, s.x, s.y, s.r, s.rot, tone.map((c) => c * (0.88 + rnd() * 0.16))));
}

// Leaf pointing along +x, length L.
export function drawLeaf(g, x, y, L, rot, col) {
  g.save();
  g.translate(x, y); g.rotate(rot);
  g.fillStyle = rgb(col);
  g.beginPath(); g.moveTo(0, 0);
  g.quadraticCurveTo(L * 0.5, -L * 0.42, L, 0);
  g.quadraticCurveTo(L * 0.5, L * 0.42, 0, 0); g.fill();
  g.strokeStyle = rgb(col, 0.55, 0.9); g.lineWidth = Math.max(1, L * 0.04);
  g.beginPath(); g.moveTo(0, 0); g.lineTo(L * 0.92, 0); g.stroke();
  g.restore();
}

// Glowing coal-red / orange blob used for fires.
export function drawEmbers(g, x, y, r, rnd) {
  for (let i = 0; i < 14; i++) {
    const a = rnd() * Math.PI * 2, d = rnd() * r * 0.8;
    const gl = g.createRadialGradient(x + Math.cos(a) * d, y + Math.sin(a) * d, 0, x + Math.cos(a) * d, y + Math.sin(a) * d, r * 0.3);
    gl.addColorStop(0, 'rgba(255,220,120,0.95)'); gl.addColorStop(0.5, 'rgba(230,90,20,0.8)'); gl.addColorStop(1, 'rgba(90,20,5,0)');
    g.fillStyle = gl;
    g.beginPath(); g.arc(x + Math.cos(a) * d, y + Math.sin(a) * d, r * 0.3, 0, Math.PI * 2); g.fill();
  }
}
