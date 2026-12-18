import * as THREE from 'three';

// Bridge models: a slab on piers over the river. The sim still walks on the
// raised deck cells; the terrain surface hides them (TerrainSurfaceView lowers
// the bank under the deck) and this view draws the actual bridge. Render only.

const STEP = 0.5;            // sample spacing along the centreline
const END_EXTEND = 0.5;      // slab runs this far past the wet part, onto the bank
const EDGE_INSET = 0.12;
const PIER_SPACING = 7;
const PIER_DEPTH = 3.0;      // below the water surface

const LOOKS = {
  stone: { top: [0.55, 0.54, 0.51], side: [0.42, 0.41, 0.39], under: [0.27, 0.26, 0.25], thick: 0.34, pier: [0.4, 0.39, 0.37] },
  wood:  { top: [0.42, 0.29, 0.17], side: [0.32, 0.22, 0.13], under: [0.2, 0.14, 0.09], thick: 0.22, pier: [0.27, 0.19, 0.11] }
};

class Mesher {
  constructor() { this.pos = []; this.col = []; }
  tri(a, b, c, color) {
    this.pos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
    for (let i = 0; i < 3; i++) this.col.push(color[0], color[1], color[2]);
  }
  quad(a, b, c, d, color) { this.tri(a, b, c, color); this.tri(a, c, d, color); }
  // Box oriented along (tx, tz): half length hl along it, half width hw across it.
  box(cx, cz, tx, tz, hl, hw, y0, y1, color) {
    const nx = -tz, nz = tx;
    const P = (l, w, y) => [cx + tx * l + nx * w, y, cz + tz * l + nz * w];
    const c = [P(-hl, -hw, y0), P(hl, -hw, y0), P(hl, hw, y0), P(-hl, hw, y0),
      P(-hl, -hw, y1), P(hl, -hw, y1), P(hl, hw, y1), P(-hl, hw, y1)];
    const dim = f => color.map(v => v * f);
    this.quad(c[4], c[5], c[6], c[7], dim(1.1));
    this.quad(c[0], c[1], c[5], c[4], dim(0.9));
    this.quad(c[1], c[2], c[6], c[5], color);
    this.quad(c[2], c[3], c[7], c[6], dim(0.9));
    this.quad(c[3], c[0], c[4], c[7], color);
  }
  mesh(material) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, material);
    m.castShadow = true;
    m.receiveShadow = true;
    return m;
  }
}

function resample(pts) {
  const out = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1];
    const len = Math.hypot(b.x - a.x, b.z - a.z);
    const n = Math.max(1, Math.round(len / STEP));
    for (let k = 0; k < n; k++) out.push({ x: a.x + (b.x - a.x) * k / n, z: a.z + (b.z - a.z) * k / n });
  }
  out.push({ x: pts[pts.length - 1].x, z: pts[pts.length - 1].z });
  return out;
}

// Smooth the centreline a little so cell-stepped causeways do not zigzag.
function smooth(s, passes) {
  let cur = s;
  for (let p = 0; p < passes; p++) {
    cur = cur.map((q, i) => (i === 0 || i === cur.length - 1) ? q : {
      x: (cur[i - 1].x + q.x * 2 + cur[i + 1].x) / 4, z: (cur[i - 1].z + q.z * 2 + cur[i + 1].z) / 4
    });
  }
  return cur;
}

export class BridgeView {
  constructor(parent, terrain) {
    this.group = new THREE.Group();
    this._parent = parent;
    this._disposables = [];
    const spans = terrain.bridgeSpans;
    if (!spans || !spans.length || !terrain.bridgeWet) return;
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
    this._disposables.push(mat);
    for (const span of spans) this._buildSpan(terrain, span, mat);
    parent.add(this.group);
  }

  _wetNear(terrain, x, z) {
    const { cols, rows, bounds, cellSize, bridgeWet } = terrain;
    const cx = Math.floor((x - bounds.minX) / cellSize), cz = Math.floor((z - bounds.minZ) / cellSize);
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        const ix = cx + dx, iz = cz + dz;
        if (ix >= 0 && iz >= 0 && ix < cols && iz < rows && bridgeWet[iz * cols + ix]) return true;
      }
    }
    return false;
  }

  _wetHere(terrain, x, z) {
    const { cols, rows, bounds, cellSize, bridgeWet } = terrain;
    const ix = Math.floor((x - bounds.minX) / cellSize), iz = Math.floor((z - bounds.minZ) / cellSize);
    return ix >= 0 && iz >= 0 && ix < cols && iz < rows && !!bridgeWet[iz * cols + ix];
  }

  _buildSpan(terrain, span, mat) {
    const look = span.tier === 1 ? LOOKS.wood : LOOKS.stone;
    const wood = span.tier === 1;
    let s = resample(span.pts);
    if (s.length < 3) return;
    s = smooth(s, span.pts.length > 2 ? 3 : 0);
    const n = s.length;
    const tan = s.map((_, i) => {
      const a = s[Math.max(0, i - 1)], b = s[Math.min(n - 1, i + 1)];
      const l = Math.hypot(b.x - a.x, b.z - a.z) || 1;
      return { x: (b.x - a.x) / l, z: (b.z - a.z) / l };
    });
    const wl = terrain.waterLevel || 0;
    const hw = span.halfWidth - EDGE_INSET;
    const near = s.map(p => this._wetNear(terrain, p.x, p.z));
    const wet = s.map(p => this._wetHere(terrain, p.x, p.z));
    const ext = Math.round(END_EXTEND / STEP);

    // Slab runs: wet samples plus a short stretch onto each bank.
    const inRun = new Array(n).fill(false);
    for (let i = 0; i < n; i++) {
      if (!near[i]) continue;
      for (let k = -ext; k <= ext; k++) if (i + k >= 0 && i + k < n) inRun[i + k] = true;
    }
    let i = 0;
    while (i < n) {
      if (!inRun[i]) { i++; continue; }
      let j = i;
      while (j < n && inRun[j]) j++;
      // Always a straight bridge, bank to bank: the run's two ends joined by one line.
      const a = s[i], b = s[j - 1];
      const len = Math.hypot(b.x - a.x, b.z - a.z);
      if (len > 1) {
        const m = Math.max(2, Math.round(len / STEP));
        const tx = (b.x - a.x) / len, tz = (b.z - a.z) / len;
        const line = [], lt = [], lw = [];
        for (let k = 0; k <= m; k++) {
          const p = { x: a.x + (b.x - a.x) * k / m, z: a.z + (b.z - a.z) * k / m };
          line.push(p); lt.push({ x: tx, z: tz }); lw.push(this._wetHere(terrain, p.x, p.z));
        }
        this._slab(terrain, line, lt, lw, 0, m, hw, look, wood, wl, mat, span.halfWidth - 0.45, span.tier);
      }
      i = j;
    }
  }

  _slab(terrain, s, tan, wet, i0, i1, hw, look, wood, wl, mat, railOff, tier) {
    if (i1 - i0 < 2) return;
    const M = new Mesher();
    const top = [], bot = [];
    // Deck height: a straight ramp between the two ends, lifted just enough to clear
    // the ground everywhere (no humps following the bank).
    const gh = [];
    for (let i = i0; i <= i1; i++) {
      const p = s[i], t = tan[i], nx = -t.z, nz = t.x;
      gh.push(Math.max(terrain.heightAt(p.x, p.z), terrain.heightAt(p.x + nx * hw, p.z + nz * hw),
        terrain.heightAt(p.x - nx * hw, p.z - nz * hw)) + 0.06);
    }
    const lin = k => gh[0] + (gh[gh.length - 1] - gh[0]) * k / (gh.length - 1);
    let lift = 0;
    for (let k = 0; k < gh.length; k++) lift = Math.max(lift, gh[k] - lin(k));
    const deckY = i => lin(i - i0) + lift;
    for (let i = i0; i <= i1; i++) {
      const p = s[i], t = tan[i];
      const nx = -t.z, nz = t.x;
      const y = lin(i - i0) + lift;
      top.push([[p.x + nx * hw, y, p.z + nz * hw], [p.x - nx * hw, y, p.z - nz * hw]]);
      bot.push([[p.x + nx * hw, y - look.thick, p.z + nz * hw], [p.x - nx * hw, y - look.thick, p.z - nz * hw]]);
    }
    const tint = (i, base) => {
      const k = wood ? (i % 2 ? 0.92 : 1.05) : (((i >> 1) % 2) ? 0.96 : 1.04);
      return base.map(v => v * k);
    };
    for (let k = 0; k < top.length - 1; k++) {
      const a = top[k], b = top[k + 1], ab = bot[k], bb = bot[k + 1], idx = i0 + k;
      M.quad(a[0], b[0], b[1], a[1], tint(idx, look.top));
      M.quad(a[1], b[1], bb[1], ab[1], look.side);
      M.quad(b[0], a[0], ab[0], bb[0], look.side);
      M.quad(ab[0], ab[1], bb[1], bb[0], look.under);
    }
    this._rails(M, deckY, s, tan, i0, i1, railOff, look, wood, tier);
    // Piers: one at each bank edge of the wet part, more between when it is long.
    let w0 = -1, w1 = -1;
    for (let i = i0; i <= i1; i++) if (wet[i]) { if (w0 < 0) w0 = i; w1 = i; }
    const piers = [];
    if (w0 >= 0) {
      const a = Math.min(w0 + 1, w1), b = Math.max(w1 - 1, a);
      piers.push(a);
      if (b > a) {
        const gaps = Math.max(1, Math.round((b - a) * STEP / PIER_SPACING));
        for (let g = 1; g <= gaps; g++) piers.push(Math.round(a + (b - a) * g / gaps));
      }
    }
    for (const i of piers) {
      const p = s[i], t = tan[i];
      const y = deckY(i) - look.thick;
      const yLow = wl - PIER_DEPTH;
      if (wood) {
        for (const side of [-1, 1]) {
          const off = (hw - 0.45) * side;
          M.box(p.x - t.z * off, p.z + t.x * off, t.x, t.z, 0.22, 0.22, yLow, y, look.pier);
        }
        M.box(p.x, p.z, t.x, t.z, 0.15, hw - 0.1, y - 0.28, y, look.pier);
      } else {
        M.box(p.x, p.z, t.x, t.z, 0.75, hw - 0.5, yLow, y, look.pier);
        M.box(p.x, p.z, t.x, t.z, 0.9, hw - 0.3, y - 0.3, y, look.side);
      }
    }
    this.group.add(M.mesh(mat));
    this._disposables.push(...this.group.children.slice(-1).map(m => m.geometry));
  }

  // Parapets (stone) or posts and rails (wood) along both deck edges.
  _rails(M, deckY, s, tan, i0, i1, off, look, wood, tier) {
    const H = tier === 3 ? 0.9 : tier === 2 ? 0.75 : 0.7;
    for (const side of [-1, 1]) {
      for (let i = i0; i < i1; i += 2) {
        const k = Math.min(i + 2, i1);
        const a = s[i], b = s[k], ta = tan[i], tb = tan[k];
        const ax = a.x - ta.z * off * side, az = a.z + ta.x * off * side;
        const bx = b.x - tb.z * off * side, bz = b.z + tb.x * off * side;
        const l = Math.hypot(bx - ax, bz - az) || 1;
        const tx = (bx - ax) / l, tz = (bz - az) / l;
        const cx = (ax + bx) / 2, cz = (az + bz) / 2;
        const y = Math.max(deckY(i), deckY(k));
        if (wood) {
          M.box(cx, cz, tx, tz, l / 2, 0.05, y + H - 0.16, y + H, look.top);
          M.box(cx, cz, tx, tz, l / 2, 0.04, y + H * 0.5, y + H * 0.5 + 0.12, look.side);
          if (((i - i0) / 2) % 2 === 0) M.box(ax, az, tx, tz, 0.09, 0.09, y - 0.1, y + H, look.side);
        } else {
          M.box(cx, cz, tx, tz, l / 2 + 0.01, 0.2, y - 0.1, y + H - 0.1, look.side);
          M.box(cx, cz, tx, tz, l / 2 + 0.01, 0.27, y + H - 0.1, y + H, look.top);
        }
      }
    }
  }

  dispose() {
    this._parent.remove(this.group);
    for (const d of this._disposables) d.dispose();
  }
}
