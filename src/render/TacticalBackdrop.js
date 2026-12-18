// ===== TacticalBackdrop.js =====
// What lies around the tactical map: the commander's tent of the team's main
// race (TacticalThemes.js). It is a picture of the WORLD plane, not of the
// screen: the table, tent floor, wall trim, props and the parchment the map is
// nailed to are one big offscreen square laid under the field and drawn
// through the same flat-plane transform as the map's ground. So it zooms,
// pans and turns with the map, never on its own.
//
// Built once per field / theme / coverage size. Outside the table lies the
// battlefield's own ground colour. Per frame only the light
// (candle, brazier, lamp) is added; it flickers unless animations are disabled.
// Table and floor come from TacticalSurfaces.js, props from TacticalProps*.js.
//
// Render only. Used by TacticalView.
import { GraphicsMode } from './GraphicsMode.js';
import { isTouchDevice } from '../input/TouchDevice.js';
import { paintTable, paintWall, paintFloor } from './TacticalSurfaces.js';
import { paintProps } from './TacticalProps.js';
import { mulberry32, hashOf, rgb, slots } from './TacticalDraw.js';
import { themeFor } from './TacticalThemes.js';

const MARGIN_U = 0.26;      // table margin beyond the map, in design units
const PAPER_U = 0.02;       // parchment margin around the map
const DESIGN_U_PER_R = 2.15; // design unit u = this x field radius (screen height at zoom 1)

export class TacticalBackdrop {
  constructor() {
    this._cache = null;
    this._key = '';
    this._world = { minX: 0, maxX: 1, minZ: 0, maxZ: 1 };
    this._px = 1024;                       // canvas size in pixels
    this._light = { x: 0, y: 0, u: 1 };    // light source, canvas pixels
    this._theme = null;
  }

  // Builds the picture when the field, theme or needed coverage changed.
  // rect: tacticalRect; cover: world radius around the field centre the
  // camera can ever show (TacticalFraming.tacticalCoverRadius); groundColor:
  // [r,g,b] of the battlefield's ground, which also fills round the table.
  prepare(rect, cover, themeId, biomeId, groundColor) {
    const R = Math.hypot(rect.hw, rect.hh);
    // Quantised so a small resize does not rebuild the whole picture.
    const step = R * 0.2;
    const S = Math.min(R * 3.4, Math.max(R * 2.2, Math.ceil(cover / step) * step));
    const theme = themeFor(themeId, biomeId);
    const px = isTouchDevice() ? 2048 : 3072;
    const key = `${rect.minX}|${rect.maxX}|${rect.minZ}|${rect.maxZ}|${S}|${px}|${theme.id}|${theme.biome || ''}|${groundColor}`;
    if (key === this._key) return;
    this._key = key;
    this._theme = theme;
    this._px = px;
    this._world = { minX: rect.cx - S, maxX: rect.cx + S, minZ: rect.cz - S, maxZ: rect.cz + S };
    this._build(rect, S, R, theme, groundColor);
  }

  // Draws the picture through `project(x, z) -> [px, py]` (the map's own
  // projection), then the light. Leaves the transform reset.
  draw(ctx, project, timeSec) {
    const w = this._world, C = this._px;
    const p0 = project(w.minX, w.minZ).slice(), p1 = project(w.maxX, w.minZ).slice(), p2 = project(w.minX, w.maxZ).slice();
    ctx.setTransform((p1[0] - p0[0]) / C, (p1[1] - p0[1]) / C, (p2[0] - p0[0]) / C, (p2[1] - p0[1]) / C, p0[0], p0[1]);
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(this._cache, 0, 0);
    this._drawLight(ctx, timeSec);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
  }

  // --- candle light (canvas pixel space) -------------------------------------

  _drawLight(ctx, t) {
    const { x, y, u } = this._light;
    const L = this._theme.light;
    const still = GraphicsMode.disableAnimations;
    // Flicker strength differs per light: a steady lamp barely moves, a brazier dances.
    const k = L.flicker;
    const f = still ? 1 : 0.92 + k * (0.045 * Math.sin(t * 9.1) + 0.03 * Math.sin(t * 17.3 + 1) + 0.02 * Math.sin(t * 33.7 + 2));
    const R = u * L.radius * f;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const g = ctx.createRadialGradient(x, y, 0, x, y, R);
    g.addColorStop(0, rgb(L.core, 1, L.alpha * f));
    g.addColorStop(0.35, rgb(L.mid, 1, L.alpha * 0.45 * f));
    g.addColorStop(1, rgb(L.mid, 0.4, 0));
    ctx.fillStyle = g;
    ctx.fillRect(x - R, y - R, R * 2, R * 2);
    // The flame itself.
    const fr = u * 0.016 * f;
    const fg = ctx.createRadialGradient(x, y, 0, x, y, fr * 3);
    fg.addColorStop(0, rgb(L.flame, 1, 1)); fg.addColorStop(0.25, rgb(L.core, 1, 0.8)); fg.addColorStop(1, rgb(L.mid, 1, 0));
    ctx.fillStyle = fg;
    ctx.beginPath(); ctx.arc(x, y, fr * 3, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  // --- static picture --------------------------------------------------------

  _build(rect, S, R, theme, groundColor) {
    const C = this._px;
    const ppu = C / (2 * S);                       // canvas pixels per world unit
    const c = document.createElement('canvas');
    c.width = C; c.height = C;
    const g = c.getContext('2d');
    const rnd = mulberry32(hashOf(theme.id + (theme.biome || '')) ^ 0x9e3779b9);
    const u = DESIGN_U_PER_R * R * ppu;            // design unit in pixels
    const w = this._world;
    // The map, then the table around it (all canvas pixels).
    const map = { x0: (rect.minX - w.minX) * ppu, y0: (rect.minZ - w.minZ) * ppu, x1: (rect.maxX - w.minX) * ppu, y1: (rect.maxZ - w.minZ) * ppu };
    const m = MARGIN_U * u;
    const tab = { x0: map.x0 - m, y0: map.y0 - m, x1: map.x1 + m, y1: map.y1 + m };
    const Tw = tab.x1 - tab.x0, Th = tab.y1 - tab.y0;

    paintFloor(g, C, rnd, groundColor, u);

    // Table: shadow on the floor, top, bevelled edge.
    g.save();
    g.shadowColor = 'rgba(0,0,0,0.75)'; g.shadowBlur = u * 0.06; g.shadowOffsetX = u * 0.02; g.shadowOffsetY = -u * 0.02;
    g.fillStyle = '#000'; g.fillRect(tab.x0, tab.y0, Tw, Th);
    g.restore();
    g.save();
    g.beginPath(); g.rect(tab.x0, tab.y0, Tw, Th); g.clip();
    g.translate(tab.x0, tab.y0);
    paintTable(g, Tw, Th, rnd, theme.look, theme.table, u);
    paintProps(theme.props, g, Tw, Th, u, rnd);
    g.restore();
    g.strokeStyle = 'rgba(0,0,0,0.7)'; g.lineWidth = u * 0.008;
    g.strokeRect(tab.x0, tab.y0, Tw, Th);
    g.strokeStyle = 'rgba(255,255,255,0.14)'; g.lineWidth = u * 0.004;
    g.strokeRect(tab.x0 + u * 0.006, tab.y0 + u * 0.006, Tw - u * 0.012, Th - u * 0.012);

    // Tent wall trim along the table's north edge, shading the table.
    const hb = 0.1 * u;
    g.save();
    g.translate(tab.x0, tab.y0 - hb);
    paintWall(g, Tw, hb * 2, rnd, theme.look, theme.wall, hb);
    g.restore();

    this._bakeFrame(g, map, u, theme.look.paper);

    // Vignette round the map, darkest at the far edge of the picture.
    const cx = (map.x0 + map.x1) / 2, cy = (map.y0 + map.y1) / 2;
    const v = g.createRadialGradient(cx, cy, R * ppu * 0.9, cx, cy, S * ppu * 1.35);
    v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(8,4,0,0.75)');
    g.fillStyle = v; g.fillRect(0, 0, C, C);

    const sl = slots(Tw, Th, u);
    this._light = { x: tab.x0 + sl.bl.x, y: tab.y0 + sl.bl.y, u };
    this._cache = c;
  }

  // The parchment the map lies on: worn edge, shadow, a stained rim, and a
  // nail in each corner. Baked, so it stays glued to the map.
  _bakeFrame(g, map, u, paper) {
    const pm = PAPER_U * u;
    const q = [[map.x0 - pm, map.y0 - pm], [map.x1 + pm, map.y0 - pm], [map.x1 + pm, map.y1 + pm], [map.x0 - pm, map.y1 + pm]];
    g.save();
    g.shadowColor = 'rgba(0,0,0,0.65)'; g.shadowBlur = u * 0.035; g.shadowOffsetX = u * 0.012; g.shadowOffsetY = -u * 0.012;
    this._edgePath(g, q, u * 0.004);
    g.fillStyle = rgb(paper); g.fill();
    g.shadowColor = 'transparent';
    g.lineWidth = u * 0.006; g.strokeStyle = rgb(paper, 0.55, 0.55); g.stroke();
    g.lineWidth = Math.max(1, u * 0.0015); g.strokeStyle = rgb(paper, 0.35, 0.8); g.stroke();
    g.restore();
    const r = pm * 0.3;
    for (const [i, cn] of q.entries()) {
      const x = cn[0] + (i === 0 || i === 3 ? 1 : -1) * pm * 0.5, y = cn[1] + (i < 2 ? 1 : -1) * pm * 0.5;
      g.save();
      g.shadowColor = 'rgba(0,0,0,0.6)'; g.shadowBlur = r * 0.8; g.shadowOffsetX = r * 0.4; g.shadowOffsetY = -r * 0.4;
      const gr = g.createRadialGradient(x - r * 0.3, y - r * 0.3, r * 0.1, x, y, r);
      gr.addColorStop(0, '#d8d2c4'); gr.addColorStop(0.45, '#6c675e'); gr.addColorStop(1, '#25221e');
      g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
      g.restore();
    }
  }

  // Worn paper outline: each side broken into short wobbly segments (fixed seed).
  _edgePath(g, q, wob) {
    const rnd = mulberry32(4242);
    g.beginPath();
    for (let s = 0; s < 4; s++) {
      const p0 = q[s], p1 = q[(s + 1) % 4];
      const n = 28;
      for (let i = 0; i < n; i++) {
        const t = i / n;
        const x = p0[0] + (p1[0] - p0[0]) * t + (rnd() - 0.5) * wob * 2;
        const y = p0[1] + (p1[1] - p0[1]) * t + (rnd() - 0.5) * wob * 2;
        if (s === 0 && i === 0) g.moveTo(x, y); else g.lineTo(x, y);
      }
    }
    g.closePath();
  }
}
