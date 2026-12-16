import { TerrainConfig, TerrainType, ObstacleKind } from '../config/TerrainConfig.js';
import { CombatConfig } from '../config/CombatConfig.js';
import { addCalderaRelief, cutCalderaBasins } from './CalderaRelief.js';

// Volcanic Caldera: a volcano on one flank of the battle, lava streams
// running from its foot (the main one between the two armies) and lava
// lakes. Lava is ordinary water cells flagged in terrain.lavaMask, so it is
// impassable and gets stone crossings exactly like a river; only the look
// differs. The volcano's steep middle is TerrainType.VOLCANO (impassable).
//
//   paint  after the features, before the water carve
//   raise  after the water carve, before the road
//   clear  after the obstacle pass

const DEFAULT_FOCUS = { a: { x: 0, z: -40 }, b: { x: 0, z: 40 } };

const isWater = t => t === TerrainType.SHALLOW_WATER || t === TerrainType.DEEP_WATER;
const smooth = t => { const c = Math.max(0, Math.min(1, t)); return c * c * (3 - 2 * c); };

function forCells(terrain, x, z, r, fn) {
  const cs = terrain.cellSize, b = terrain.bounds;
  const ix0 = Math.max(0, Math.floor((x - r - b.minX) / cs));
  const ix1 = Math.min(terrain.cols - 1, Math.floor((x + r - b.minX) / cs));
  const iz0 = Math.max(0, Math.floor((z - r - b.minZ) / cs));
  const iz1 = Math.min(terrain.rows - 1, Math.floor((z + r - b.minZ) / cs));
  for (let iz = iz0; iz <= iz1; iz++) {
    for (let ix = ix0; ix <= ix1; ix++) {
      const dx = terrain.cellCenterX(ix) - x, dz = terrain.cellCenterZ(iz) - z;
      if (dx * dx + dz * dz <= r * r) fn(iz * terrain.cols + ix);
    }
  }
}

// One round blot of lava with a bare rock rim.
function paintBlot(terrain, x, z, deep, shallow) {
  const { types, lavaMask } = terrain;
  forCells(terrain, x, z, shallow + 2.4, i => {
    if (!isWater(types[i])) types[i] = TerrainType.ROCKY;
  });
  forCells(terrain, x, z, shallow, i => {
    if (types[i] !== TerrainType.DEEP_WATER) types[i] = TerrainType.SHALLOW_WATER;
    lavaMask[i] = 1;
  });
  forCells(terrain, x, z, deep, i => { types[i] = TerrainType.DEEP_WATER; });
}

function paintLake(terrain, blots, rng, x, z, radius) {
  paintBlot(terrain, x, z, radius * 0.6, radius);
  blots.push({ x, z, r: radius });
  // Lobes, so a lake is not a perfect circle.
  for (let k = 0; k < 4; k++) {
    const a = rng() * Math.PI * 2, d = radius * (0.55 + rng() * 0.35);
    const lx = x + Math.cos(a) * d, lz = z + Math.sin(a) * d, r = radius * (0.35 + rng() * 0.25);
    paintBlot(terrain, lx, lz, r * 0.4, r);
    blots.push({ x: lx, z: lz, r });
  }
}

// A meandering stream through `points`. The meander dies out near the
// points, so the main stream crosses right between the armies.
function paintStream(terrain, blots, rng, points, halfWidth) {
  const bankWidth = halfWidth + 1.3;
  const amp = 5 + rng() * 4, freq = 0.05 + rng() * 0.03, phase = rng() * Math.PI * 2;
  const path = [];
  let run = 0;
  for (let s = 0; s + 1 < points.length; s++) {
    const p = points[s], q = points[s + 1];
    const len = Math.hypot(q.x - p.x, q.z - p.z) || 1;
    const nx = -(q.z - p.z) / len, nz = (q.x - p.x) / len;
    for (let t = 0; t < len; t += 1, run += 1) {
      const calm = smooth(Math.min(t, len - t) / 28);
      const off = Math.sin(run * freq + phase) * amp * calm;
      const x = p.x + (q.x - p.x) * (t / len) + nx * off;
      const z = p.z + (q.z - p.z) * (t / len) + nz * off;
      paintBlot(terrain, x, z, halfWidth, bankWidth);
      path.push({ x, z, bankWidth });
      blots.push({ x, z, r: bankWidth });
    }
  }
  return path;
}

// Eases the ground near lava down to a low bank, so lakes and streams lie in
// shallow valleys instead of pits with cliffs.
function openValleys(terrain, blots, level) {
  const H = terrain.height, cs = terrain.cellSize, b = terrain.bounds;
  const cols = terrain.cols + 1;
  const REACH = 26;
  const near = new Map();
  for (const o of blots) {
    const r = o.r + REACH;
    const ix0 = Math.max(0, Math.floor((o.x - r - b.minX) / cs));
    const ix1 = Math.min(terrain.cols, Math.ceil((o.x + r - b.minX) / cs));
    const iz0 = Math.max(0, Math.floor((o.z - r - b.minZ) / cs));
    const iz1 = Math.min(terrain.rows, Math.ceil((o.z + r - b.minZ) / cs));
    for (let iz = iz0; iz <= iz1; iz++) {
      for (let ix = ix0; ix <= ix1; ix++) {
        const d = Math.hypot(b.minX + ix * cs - o.x, b.minZ + iz * cs - o.z) - o.r;
        if (d >= REACH) continue;
        const k = iz * cols + ix;
        const old = near.get(k);
        if (old === undefined || d < old) near.set(k, d);
      }
    }
  }
  const bank = level + 0.6;
  for (const [k, d] of near) {
    const ix = k % cols, iz = (k / cols) | 0;
    const h = H.getVertex(ix, iz);
    if (h <= bank) continue;
    H.setVertex(ix, iz, bank + (h - bank) * smooth((d - 2) / (REACH - 2)));
  }
}

// The water carve digs below the surface right up to the edge of the dry
// cells, which reads as wading in a river but as standing inside the lava
// here. Lifts every vertex shared by lava and dry ground just clear of it.
const SHORE_LIFT = 0.12;

function liftShore(terrain) {
  const { cols, rows, types, lavaMask } = terrain;
  const H = terrain.height;
  const min = terrain.waterLevel + SHORE_LIFT;
  for (let iz = 1; iz < rows; iz++) {
    for (let ix = 1; ix < cols; ix++) {
      const i = iz * cols + ix;
      let lava = false, dry = false;
      for (const c of [i, i - 1, i - cols, i - cols - 1]) {
        if (!isWater(types[c])) dry = true;
        else if (lavaMask[c]) lava = true;
      }
      if (lava && dry && H.getVertex(ix, iz) < min) H.setVertex(ix, iz, min);
    }
  }
}

export const TerrainLavaPass = {
  // lakeLevel: null on flat terrain (no heights to shape).
  paint(terrain, { rng, lakeLevel }) {
    if (lakeLevel !== null) addCalderaRelief(terrain, rng, lakeLevel);
    const cfg = TerrainConfig.volcano;
    const mb = CombatConfig.mapBounds;
    const focus = terrain.armyFocus || DEFAULT_FOCUS;
    const mid = { x: (focus.a.x + focus.b.x) / 2, z: (focus.a.z + focus.b.z) / 2 };
    const al = Math.hypot(focus.b.x - focus.a.x, focus.b.z - focus.a.z) || 1;
    const u = { x: (focus.b.x - focus.a.x) / al, z: (focus.b.z - focus.a.z) / al };
    const n = { x: -u.z, z: u.x };
    const side = rng() < 0.5 ? -1 : 1;
    const at = (across, along) => ({
      x: mid.x + n.x * across * side + u.x * along,
      z: mid.z + n.z * across * side + u.z * along
    });
    const limit = (p, m) => ({
      x: Math.max(mb.minX + m, Math.min(mb.maxX - m, p.x)),
      z: Math.max(mb.minZ + m, Math.min(mb.maxZ - m, p.z))
    });

    const dist = cfg.distance[0] + rng() * (cfg.distance[1] - cfg.distance[0]);
    const peak = limit(at(dist, (rng() - 0.5) * 70), cfg.radius + 6);
    terrain.volcano = { x: peak.x, z: peak.z, radius: cfg.radius };
    terrain.lavaMask = new Uint8Array(terrain.cols * terrain.rows);
    const blots = [];

    const footToward = (to) => {
      const l = Math.hypot(to.x - peak.x, to.z - peak.z) || 1;
      return {
        x: peak.x + (to.x - peak.x) / l * cfg.radius * 0.94,
        z: peak.z + (to.z - peak.z) / l * cfg.radius * 0.94,
        angle: Math.atan2(to.z - peak.z, to.x - peak.x)
      };
    };

    // Main stream: volcano foot -> between the armies -> a lake far across.
    const middle = at(0, (rng() - 0.5) * 6);
    const end = limit(at(-(150 + rng() * 60), (rng() - 0.5) * 80), 40);
    const start = footToward(middle);
    const main = paintStream(terrain, blots, rng, [start, middle, end], 2.2);
    paintLake(terrain, blots, rng, end.x, end.z, 14 + rng() * 5);
    (terrain._riverPaths || (terrain._riverPaths = [])).push(main);

    // A side stream off to one flank of the volcano, ending in a lake.
    const turn = (rng() < 0.5 ? -1 : 1) * (1.2 + rng() * 0.5);
    const a2 = start.angle + turn;
    const from = {
      x: peak.x + Math.cos(a2) * cfg.radius * 0.94,
      z: peak.z + Math.sin(a2) * cfg.radius * 0.94
    };
    const len = 55 + rng() * 40;
    const to = limit({ x: from.x + Math.cos(a2) * len, z: from.z + Math.sin(a2) * len }, 30);
    paintStream(terrain, blots, rng, [from, to], 1.6);
    paintLake(terrain, blots, rng, to.x, to.z, 13 + rng() * 6);

    // Loose lakes near the battle, clear of the armies and the volcano.
    const wanted = 2 + Math.floor(rng() * 2);
    for (let made = 0, tries = 0; made < wanted && tries < 90; tries++) {
      const r = 10 + rng() * 8;
      const p = { x: mid.x + (rng() - 0.5) * 360, z: mid.z + (rng() - 0.5) * 360 };
      if (p.x < mb.minX + 30 || p.x > mb.maxX - 30 || p.z < mb.minZ + 30 || p.z > mb.maxZ - 30) continue;
      if ([focus.a, focus.b].some(f => Math.hypot(p.x - f.x, p.z - f.z) < r * 1.5 + 34)) continue;
      if (Math.hypot(p.x - peak.x, p.z - peak.z) < cfg.radius + r * 1.6) continue;
      if (blots.some(o => Math.hypot(p.x - o.x, p.z - o.z) < o.r + r + 22)) continue;
      paintLake(terrain, blots, rng, p.x, p.z, r);
      made++;
    }

    if (lakeLevel !== null) openValleys(terrain, blots, lakeLevel);

    // Glowing runnels from the crater down the cone (look only).
    terrain.volcano.runnels = [start.angle, a2, start.angle - turn * 1.4, start.angle + Math.PI]
      .map(angle => ({ angle, wobble: rng() * Math.PI * 2 }));
  },

  raise(terrain, { lakeLevel }) {
    const v = terrain.volcano;
    if (!v) return;
    if (lakeLevel !== null) cutCalderaBasins(terrain);
    const cfg = TerrainConfig.volcano;
    const R = v.radius;
    const rimR = R * cfg.craterShare;
    const cone = d => cfg.height * Math.pow(Math.max(0, 1 - d / R), 1.7);

    forCells(terrain, v.x, v.z, R * cfg.blockShare, i => {
      if (!isWater(terrain.types[i])) terrain.types[i] = TerrainType.VOLCANO;
    });

    if (lakeLevel !== null) {
      const H = terrain.height, cs = terrain.cellSize, b = terrain.bounds;
      const wet = (cx, cz) => cx >= 0 && cz >= 0 && cx < terrain.cols && cz < terrain.rows &&
        isWater(terrain.types[cz * terrain.cols + cx]);
      const base = lakeLevel + 1;
      const ix0 = Math.max(0, Math.floor((v.x - R - b.minX) / cs));
      const ix1 = Math.min(terrain.cols, Math.ceil((v.x + R - b.minX) / cs));
      const iz0 = Math.max(0, Math.floor((v.z - R - b.minZ) / cs));
      const iz1 = Math.min(terrain.rows, Math.ceil((v.z + R - b.minZ) / cs));
      for (let iz = iz0; iz <= iz1; iz++) {
        for (let ix = ix0; ix <= ix1; ix++) {
          const dx = b.minX + ix * cs - v.x, dz = b.minZ + iz * cs - v.z;
          const d = Math.hypot(dx, dz);
          if (d >= R) continue;
          if (wet(ix - 1, iz - 1) || wet(ix, iz - 1) || wet(ix - 1, iz) || wet(ix, iz)) continue;
          const f = 1 - d / R;
          const a = Math.atan2(dz, dx);
          // Gullies down the flanks.
          const gully = (Math.sin(a * 9 + d * 0.08) * 0.6 + Math.sin(a * 17 - d * 0.13) * 0.4) *
            f * (1 - f) * 7;
          let rise = cone(d) + gully;
          if (d < rimR) {
            const t = d / rimR;
            rise = cone(rimR) - cfg.craterDepth * (1 - t * t * t) + gully * t;
          }
          const h = H.getVertex(ix, iz);
          H.setVertex(ix, iz, h + (base - h) * smooth(f * 2.5) + rise);
        }
      }
      v.craterRadius = rimR;
      v.craterY = base + cone(rimR) - cfg.craterDepth * 0.55;
    }

    const runnel = new Uint8Array(terrain.cols * terrain.rows);
    for (const r of v.runnels) {
      for (let d = rimR * 0.9; d < R * 0.99; d += 0.8) {
        const a = r.angle + Math.sin(d * 0.14 + r.wobble) * 0.16 * Math.min(1, (R - d) / 20);
        forCells(terrain, v.x + Math.cos(a) * d, v.z + Math.sin(a) * d,
          1.4 + 1.2 * (1 - d / R), i => { runnel[i] = 1; });
      }
    }
    terrain.runnelMask = runnel;
    (terrain.roadGaps || (terrain.roadGaps = [])).push({ x: v.x, z: v.z, r: R * 0.86 });
  },

  // Runs once the crossings are laid. Nothing grows or stands on the cone.
  clear(terrain) {
    const v = terrain.volcano;
    if (!v) return;
    if (terrain.waterLevel !== undefined && terrain.waterLevel !== null) liftShore(terrain);
    const r = v.radius * TerrainConfig.volcano.blockShare + 3;
    const inside = (x, z) => Math.hypot(x - v.x, z - v.z) < r;
    terrain.removeObstaclesWhere(o => o.kind === ObstacleKind.WALL
      ? inside(o.x1, o.z1) || inside(o.x2, o.z2)
      : inside(o.x, o.z));
  }
};
