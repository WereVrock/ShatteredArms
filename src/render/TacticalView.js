// ===== TacticalView.js =====
// The map the game shows when the camera is zoomed far out: the whole
// battlefield seen from straight above, drawn on a 2D canvas laid over the 3D
// one, with elevation contour lines and one emblem per unit. It hides the 3D
// scene completely, so the edge of the generated terrain can never show.
//
// SceneSetup flies the real camera to a top-down pose framing the field
// (`tacticalBlend` 0..1), and everything here is projected through that same
// camera. Mouse picking (raycasts) therefore keeps working on the map.
//
// Render only: reads units and terrain, changes nothing in the sim.
import { ActiveTerrain } from '../session/ActiveTerrain.js';
import { TerrainType } from '../config/TerrainConfig.js';
import { getShieldEntry } from './ShieldIconBuilder.js';
import { tacticalRect, tacticalCoverRadius } from './TacticalFraming.js';
import { TeamColors } from './TeamColors.js';
import { TacticalBackdrop } from './TacticalBackdrop.js';
import { majorityThemeId } from './TacticalThemes.js';
import { buildMarks } from './TacticalMarks.js';

const SAMPLE_STEP = 4;        // world units between height samples for contours
const CONTOUR_EVERY = 4;      // world height between thin lines
const INDEX_EVERY = 5;        // every 5th line (20 units) is drawn bolder
const FILL_PX_PER_UNIT = 0.5; // ground picture resolution
const EMBLEM_PX = 30;         // emblem size on screen
const SHOW_FROM = 0.6;        // blend where the map starts to fade in

const GROUND = [0x6b, 0x74, 0x4a];
const WATER = [0x2f, 0x5a, 0x7e];
const ROCK = [0x5a, 0x4a, 0x42];
const ROAD = [0x9a, 0x86, 0x62];
const SAND = [0xa8, 0x98, 0x6a];
const MUD = [0x57, 0x44, 0x30];

function colorOfType(type) {
  switch (type) {
    case TerrainType.SHALLOW_WATER: case TerrainType.DEEP_WATER: return WATER;
    case TerrainType.CLIFF: case TerrainType.VOLCANO: case TerrainType.ROCKY: return ROCK;
    case TerrainType.ROAD: case TerrainType.ROAD_STONE: case TerrainType.BRIDGE_WOOD: return ROAD;
    case TerrainType.SAND: return SAND;
    case TerrainType.MUD: return MUD;
    default: return GROUND;
  }
}

export class TacticalView {
  constructor(sceneSetup) {
    this.sceneSetup = sceneSetup;
    const host = sceneSetup.renderer.domElement;
    // A new battle builds a new renderer: drop the previous map canvas.
    const old = document.getElementById('tacticalCanvas');
    if (old) old.remove();
    this._canvas = document.createElement('canvas');
    this._canvas.id = 'tacticalCanvas';
    const st = this._canvas.style;
    st.position = 'fixed'; st.top = '-1px'; st.left = '-1px';
    st.width = 'calc(100vw + 2px)'; st.height = 'calc(100vh + 2px)';
    st.pointerEvents = 'none'; st.display = 'none';
    host.insertAdjacentElement('afterend', this._canvas);
    this._ctx = this._canvas.getContext('2d');

    this._terrain = null;
    this._rect = null;
    this._floorColor = GROUND;
    this._ground = null;        // offscreen picture of the ground
    this._lines = [];           // [{ thick, seg: Float32Array [x1,z1,x2,z2,y]* }]
    this._shieldCanvases = new Map();
    this._vp = new Float32Array(16);
    this._backdrop = new TacticalBackdrop();   // the commander's tent around the map
    this._tmp = [0, 0];
    this._playerTeamId = 'blue';
    this._themeId = null;                      // chosen once, when the battle starts
  }

  // Called every frame after the 3D render.
  update(unitsById) {
    // The tent follows the race most of the player's team is made of, read at
    // the first frame with units (battle start), not when the map first opens.
    if (!this._themeId) this._themeId = this._fixedThemeId || majorityThemeId(unitsById, this._playerTeamId);
    const blend = this.sceneSetup.tacticalBlend || 0;
    if (blend < SHOW_FROM) {
      if (this._canvas.style.display !== 'none') this._canvas.style.display = 'none';
      return;
    }
    const terrain = ActiveTerrain.get();
    if (terrain !== this._terrain) this._buildFor(terrain);
    this._canvas.style.display = 'block';
    this._canvas.style.opacity = String(Math.min(1, (blend - SHOW_FROM) / (1 - SHOW_FROM)));
    this._fitCanvas();
    this._draw(unitsById);
  }

  // Campaign: the tent follows the army picked at the start, never the roster.
  // Null (custom battle, multiplayer, scenario) = the team's majority race.
  setFixedTheme(themeId) { this._fixedThemeId = themeId || null; this._themeId = null; }

  setPlayerTeamId(teamId) { this._playerTeamId = teamId; this._themeId = null; }

  dispose() { this._canvas.remove(); }

  // --- static data ---------------------------------------------------------

  _buildFor(terrain) {
    this._terrain = terrain;
    this._rect = tacticalRect(terrain);
    this._ground = this._buildGround(terrain);
    this._marks = buildMarks(terrain, this._rect);
    this._floorColor = this._dominantColor(this._ground);
    this._lines = this._buildContours(terrain);
  }

  _buildGround(terrain) {
    const r = this._rect;
    const w = Math.max(2, Math.round((r.maxX - r.minX) * FILL_PX_PER_UNIT));
    const h = Math.max(2, Math.round((r.maxZ - r.minZ) * FILL_PX_PER_UNIT));
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const g = c.getContext('2d');
    const img = g.createImageData(w, h);
    const elevated = terrain && terrain.hasElevation;
    for (let j = 0; j < h; j++) {
      const z = r.minZ + (j + 0.5) / FILL_PX_PER_UNIT;
      for (let i = 0; i < w; i++) {
        const x = r.minX + (i + 0.5) / FILL_PX_PER_UNIT;
        const col = terrain ? colorOfType(terrain.typeAt(x, z)) : GROUND;
        // Light from the north-west: slopes facing it brighten, others darken.
        let k = 1;
        if (elevated) {
          const d = 1.5;
          const slope = (terrain.heightAt(x - d, z - d) - terrain.heightAt(x + d, z + d)) / (2 * d);
          k = Math.max(0.7, Math.min(1.3, 1 + slope * 0.35));
        }
        const o = (j * w + i) * 4;
        img.data[o] = Math.min(255, col[0] * k);
        img.data[o + 1] = Math.min(255, col[1] * k);
        img.data[o + 2] = Math.min(255, col[2] * k);
        img.data[o + 3] = 255;
      }
    }
    g.putImageData(img, 0, 0);
    return c;
  }

  // The most common ground colour of the picture (median per channel of a
  // 16 x 16 downscale), used for the floor round the table.
  _dominantColor(img) {
    const n = 16;
    const c = document.createElement('canvas');
    c.width = c.height = n;
    const g = c.getContext('2d');
    g.imageSmoothingEnabled = true;
    g.drawImage(img, 0, 0, n, n);
    const d = g.getImageData(0, 0, n, n).data;
    const out = [];
    for (let ch = 0; ch < 3; ch++) {
      const v = [];
      for (let i = 0; i < n * n; i++) v.push(d[i * 4 + ch]);
      v.sort((a, b) => a - b);
      out.push(v[v.length >> 1]);
    }
    return out;
  }

  // Marching squares over a coarse height grid; one level per CONTOUR_EVERY.
  _buildContours(terrain) {
    if (!terrain || !terrain.hasElevation) return [];
    const r = this._rect;
    const nx = Math.ceil((r.maxX - r.minX) / SAMPLE_STEP) + 1;
    const nz = Math.ceil((r.maxZ - r.minZ) / SAMPLE_STEP) + 1;
    const H = new Float32Array(nx * nz);
    let lo = Infinity, hi = -Infinity;
    for (let j = 0; j < nz; j++) {
      for (let i = 0; i < nx; i++) {
        const v = terrain.heightAt(r.minX + i * SAMPLE_STEP, r.minZ + j * SAMPLE_STEP);
        H[j * nx + i] = v;
        if (v < lo) lo = v;
        if (v > hi) hi = v;
      }
    }
    const thin = [], thick = [];
    const first = Math.ceil(lo / CONTOUR_EVERY);
    const last = Math.floor(hi / CONTOUR_EVERY);
    for (let n = first; n <= last; n++) {
      const level = n * CONTOUR_EVERY;
      const out = (n % INDEX_EVERY === 0) ? thick : thin;
      for (let j = 0; j < nz - 1; j++) {
        for (let i = 0; i < nx - 1; i++) {
          const a = H[j * nx + i], b = H[j * nx + i + 1];
          const c = H[(j + 1) * nx + i + 1], d = H[(j + 1) * nx + i];
          // Cells that do not straddle the level (flat ground included) add nothing.
          const mn = Math.min(a, b, c, d), mx = Math.max(a, b, c, d);
          if (level <= mn || level > mx) continue;
          const x0 = r.minX + i * SAMPLE_STEP, z0 = r.minZ + j * SAMPLE_STEP;
          const pts = [];
          const edge = (p, q, xa, za, xb, zb) => {
            if ((p < level) === (q < level)) return;
            const t = (level - p) / (q - p);
            pts.push(xa + (xb - xa) * t, za + (zb - za) * t);
          };
          edge(a, b, x0, z0, x0 + SAMPLE_STEP, z0);
          edge(b, c, x0 + SAMPLE_STEP, z0, x0 + SAMPLE_STEP, z0 + SAMPLE_STEP);
          edge(c, d, x0 + SAMPLE_STEP, z0 + SAMPLE_STEP, x0, z0 + SAMPLE_STEP);
          edge(d, a, x0, z0 + SAMPLE_STEP, x0, z0);
          if (pts.length === 4) out.push(pts[0], pts[1], pts[2], pts[3], level);
          else if (pts.length === 8) {
            out.push(pts[0], pts[1], pts[2], pts[3], level);
            out.push(pts[4], pts[5], pts[6], pts[7], level);
          }
        }
      }
    }
    return [{ thick: false, seg: new Float32Array(thin) }, { thick: true, seg: new Float32Array(thick) }];
  }

  // --- per frame -----------------------------------------------------------

  _fitCanvas() {
    const dpr = this.sceneSetup.renderer.getPixelRatio();
    const w = Math.round(this._canvas.clientWidth * dpr);
    const h = Math.round(this._canvas.clientHeight * dpr);
    if (this._canvas.width !== w || this._canvas.height !== h) {
      this._canvas.width = w;
      this._canvas.height = h;
    }
  }

  // Fills this._vp (column-major projection * view) for the current camera.
  _updateMatrix() {
    const cam = this.sceneSetup.camera;
    cam.updateMatrixWorld();
    const p = cam.projectionMatrix.elements, v = cam.matrixWorldInverse.elements, m = this._vp;
    for (let c = 0; c < 4; c++) {
      for (let r = 0; r < 4; r++) {
        m[c * 4 + r] = p[r] * v[c * 4] + p[4 + r] * v[c * 4 + 1] +
          p[8 + r] * v[c * 4 + 2] + p[12 + r] * v[c * 4 + 3];
      }
    }
  }

  // World point to canvas pixels, written to out[0], out[1].
  _project(x, y, z, out, W, H) {
    const m = this._vp;
    const cx = m[0] * x + m[4] * y + m[8] * z + m[12];
    const cy = m[1] * x + m[5] * y + m[9] * z + m[13];
    const cw = m[3] * x + m[7] * y + m[11] * z + m[15];
    out[0] = (cx / cw * 0.5 + 0.5) * W;
    out[1] = (1 - (cy / cw * 0.5 + 0.5)) * H;
  }

  _draw(unitsById) {
    const ctx = this._ctx;
    const W = this._canvas.width, H = this._canvas.height;
    this._updateMatrix();
    ctx.setTransform(1, 0, 0, 1, 0, 0);

    ctx.fillStyle = '#0c0a08';
    ctx.fillRect(0, 0, W, H);
    const r = this._rect;
    const a = [0, 0], b = [0, 0], d = [0, 0];
    this._project(r.minX, 0, r.minZ, a, W, H);
    this._project(r.maxX, 0, r.minZ, b, W, H);
    this._project(r.minX, 0, r.maxZ, d, W, H);
    // Tent table, floor and parchment: a picture of the world plane drawn
    // through the same transform as the ground, so it moves with the map.
    const cam = this.sceneSetup.camera;
    this._backdrop.prepare(r, tacticalCoverRadius(r, cam.aspect, cam.fov), this._themeId,
      this._terrain ? this._terrain.dominantBiome : null, this._floorColor);
    this._backdrop.draw(ctx, (x, z) => { this._project(x, 0, z, this._tmp, W, H); return this._tmp; }, performance.now() / 1000);
    // Ground picture, placed by its three projected corners (flat ground plane).
    const gw = this._ground.width, gh = this._ground.height;
    ctx.setTransform((b[0] - a[0]) / gw, (b[1] - a[1]) / gw, (d[0] - a[0]) / gh, (d[1] - a[1]) / gh, a[0], a[1]);
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(this._ground, 0, 0);
    ctx.setTransform(1, 0, 0, 1, 0, 0);

    // Mud, trees, rocks and bushes: same corners, their own (finer) picture.
    const mw = this._marks.width, mh = this._marks.height;
    ctx.setTransform((b[0] - a[0]) / mw, (b[1] - a[1]) / mw, (d[0] - a[0]) / mh, (d[1] - a[1]) / mh, a[0], a[1]);
    ctx.drawImage(this._marks, 0, 0);
    ctx.setTransform(1, 0, 0, 1, 0, 0);

    const pxPerUnit = Math.hypot(b[0] - a[0], b[1] - a[1]) / (r.maxX - r.minX);

    this._drawContours(ctx, W, H);
    this._drawUnits(ctx, unitsById, W, H, pxPerUnit);
  }

  _drawContours(ctx, W, H) {
    const p = [0, 0], q = [0, 0];
    const lw = Math.max(1, W / 1400);
    for (const set of this._lines) {
      const s = set.seg;
      if (s.length === 0) continue;
      ctx.strokeStyle = set.thick ? 'rgba(25,14,4,0.9)' : 'rgba(25,14,4,0.55)';
      ctx.lineWidth = set.thick ? lw * 1.7 : lw;
      ctx.beginPath();
      for (let i = 0; i < s.length; i += 5) {
        this._project(s[i], s[i + 4], s[i + 1], p, W, H);
        this._project(s[i + 2], s[i + 4], s[i + 3], q, W, H);
        ctx.moveTo(p[0], p[1]);
        ctx.lineTo(q[0], q[1]);
      }
      ctx.stroke();
    }
  }

  _shieldCanvas(unit) {
    const lead = unit.soldiers && unit.soldiers[0];
    if (!lead || !lead.unitTypeDef) return null;
    const entry = getShieldEntry(lead.unitTypeDef, unit.teamId, lead.isThrall === true);
    let c = this._shieldCanvases.get(entry);
    if (!c) {
      c = document.createElement('canvas');
      c.width = c.height = 128;
      const g = c.getContext('2d');
      for (const piece of entry.pieces) g.drawImage(piece.image, 0, 0, 128, 128);
      this._shieldCanvases.set(entry, c);
    }
    return c;
  }

  _drawUnits(ctx, unitsById, W, H, pxPerUnit) {
    if (!unitsById) return;
    const dpr = this.sceneSetup.renderer.getPixelRatio();
    const size = EMBLEM_PX * dpr;
    const o = [0, 0];
    const items = [];
    for (const unit of unitsById.values()) {
      if (unit.animatedFreed) continue;
      const alive = unit.getAliveSoldiers();
      if (alive.length === 0) continue;
      let ax = 0, az = 0;
      for (const s of alive) { ax += s.pos.x; az += s.pos.z; }
      ax /= alive.length; az /= alive.length;
      this._project(ax, ActiveTerrain.heightAt(ax, az), az, o, W, H);
      items.push({ unit, n: alive.length, hx: o[0], hy: o[1], x: o[0], y: o[1] });
    }

    // Emblems standing on top of each other are pushed apart (a few passes);
    // a thin leader line keeps each one tied to where its unit really is.
    const minD = size * 1.05;
    for (let pass = 0; pass < 12; pass++) {
      for (let i = 0; i < items.length; i++) {
        for (let j = i + 1; j < items.length; j++) {
          const a = items[i], b = items[j];
          let dx = b.x - a.x, dy = b.y - a.y;
          let d = Math.hypot(dx, dy);
          if (d >= minD) continue;
          if (d < 0.01) { dx = ((i + j) % 2 ? 1 : -1); dy = 0.3; d = Math.hypot(dx, dy); }
          const push = (minD - d) / 2;
          a.x -= dx / d * push; a.y -= dy / d * push;
          b.x += dx / d * push; b.y += dy / d * push;
        }
      }
    }

    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.font = `bold ${Math.round(10 * dpr)}px sans-serif`;
    ctx.lineJoin = 'round';
    for (const it of items) {
      const unit = it.unit;
      const team = '#' + (TeamColors[unit.teamId] ?? 0xaaaaaa).toString(16).padStart(6, '0');
      const moved = Math.hypot(it.x - it.hx, it.y - it.hy) > size * 0.3;
      if (moved) {
        ctx.strokeStyle = team;
        ctx.lineWidth = 2 * dpr;
        ctx.beginPath();
        ctx.moveTo(it.hx, it.hy);
        ctx.lineTo(it.x, it.y);
        ctx.stroke();
      }
      // The ground the unit holds, so the block's size reads on the map.
      ctx.fillStyle = team;
      ctx.globalAlpha = moved ? 0.9 : 0.28;
      ctx.beginPath();
      ctx.arc(it.hx, it.hy, moved ? 3 * dpr : Math.max(size * 0.22, Math.sqrt(it.n) * 1.4 * pxPerUnit), 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;

      const shield = this._shieldCanvas(unit);
      if (shield) ctx.drawImage(shield, it.x - size / 2, it.y - size / 2, size, size);
      else { ctx.beginPath(); ctx.arc(it.x, it.y, size * 0.3, 0, Math.PI * 2); ctx.fill(); }

      ctx.lineWidth = 3 * dpr;
      ctx.strokeStyle = 'rgba(0,0,0,0.85)';
      ctx.fillStyle = '#fff';
      const label = String(it.n);
      ctx.strokeText(label, it.x, it.y + size / 2 + 1);
      ctx.fillText(label, it.x, it.y + size / 2 + 1);
    }
  }
}
