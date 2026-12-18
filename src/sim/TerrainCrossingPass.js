import { TerrainType, ObstacleKind } from '../config/TerrainConfig.js';
import { CombatConfig } from '../config/CombatConfig.js';
import { raiseBridgeCells, addBridgeParapets } from './TerrainGenerator.js';
import { BridgeTiers, isDeckType, snapshotWater, paintDeckCircle, markBridgeWater, addBridgeSpan } from './BridgeTiers.js';

// Water is impassable, so after all water is painted:
//   1. every river gets at most one extra bridge near the battle (a tier
//      below the main road's bridge; see BridgeTiers.js),
//   2. if the two armies still cannot reach each other on foot, a causeway
//      is laid across the narrowest water on the way,
//   3. plants and rocks left standing in water are removed.

const CAUSEWAY_HALF_WIDTH = 3;
const MIN_CAUSEWAY_CELLS = 4;
const BRIDGE_OFFSETS = [-52, 62];

function isWaterType(t) {
  return t === TerrainType.SHALLOW_WATER || t === TerrainType.DEEP_WATER;
}

function paintDeck(terrain, wet, x1, z1, x2, z2, halfWidth, type) {
  const len = Math.hypot(x2 - x1, z2 - z1);
  const n = Math.max(1, Math.ceil(len));
  for (let i = 0; i <= n; i++) {
    const f = i / n;
    const x = x1 + (x2 - x1) * f, z = z1 + (z2 - z1) * f;
    paintDeckCircle(terrain, wet, x, z, halfWidth, type);
  }
}

// Distance from (x,z) to the nearest point of any bridge in `list`.
function nearestBridgeDist(list, x, z) {
  let best = Infinity;
  for (const b of list) {
    const pts = b.pts && b.pts.length ? b.pts : [{ x: b.x1, z: b.z1 }, { x: b.x2, z: b.z2 }];
    for (let i = 0; i < pts.length; i++) {
      best = Math.min(best, Math.hypot(pts[i].x - x, pts[i].z - z));
      if (i) {
        const mx = (pts[i].x + pts[i - 1].x) / 2, mz = (pts[i].z + pts[i - 1].z) / 2;
        best = Math.min(best, Math.hypot(mx - x, mz - z));
      }
    }
  }
  return best;
}

// Bridges closer than this to another one are not built.
const MIN_BRIDGE_GAP = 40;

// One extra bridge per river, never more. The main road's bridge (if the road
// crosses this river) counts as the first; the extra is always wooden.
function riverBridges(terrain) {
  const bridges = [];
  const taken = [...(terrain.roadBridges || [])];
  const mb = CombatConfig.mapBounds;
  const focus = terrain.armyFocus;
  const mid = focus
    ? { x: (focus.a.x + focus.b.x) / 2, z: (focus.a.z + focus.b.z) / 2 }
    : { x: 0, z: 0 };
  const paths = terrain._riverPaths || [];
  paths.forEach((path, pi) => {
    if (path.length < 10) return;
    // A bridge with no road over it is always a wooden one.
    const tier = 1;
    const alongX = Math.abs(path[path.length - 1].x - path[0].x) >=
                   Math.abs(path[path.length - 1].z - path[0].z);
    // Try the near-army spots in turn and keep the first that fits.
    for (let k = 0; k < BRIDGE_OFFSETS.length; k++) {
      const off = BRIDGE_OFFSETS[(pi + k) % BRIDGE_OFFSETS.length];
      const want = (alongX ? mid.x : mid.z) + off;
      let idx = -1, best = 3;
      for (let i = 0; i < path.length; i++) {
        const d = Math.abs((alongX ? path[i].x : path[i].z) - want);
        if (d < best) { best = d; idx = i; }
      }
      if (idx < 0) continue;
      const p = path[idx];
      if (p.x < mb.minX || p.x > mb.maxX || p.z < mb.minZ || p.z > mb.maxZ) continue;
      if (nearestBridgeDist(taken, p.x, p.z) < MIN_BRIDGE_GAP) continue;
      const a = path[Math.max(0, idx - 3)], b = path[Math.min(path.length - 1, idx + 3)];
      const len = Math.hypot(b.x - a.x, b.z - a.z) || 1;
      const nx = -(b.z - a.z) / len, nz = (b.x - a.x) / len;
      const reach = p.bankWidth + 3.5;
      const cand = {
        tier,
        x1: p.x - nx * reach, z1: p.z - nz * reach,
        x2: p.x + nx * reach, z2: p.z + nz * reach
      };
      bridges.push(cand);
      taken.push(cand);
      break;
    }
  });
  return bridges;
}

// 0-1 breadth first search from a to b over the playable field: dry cells are
// free, water cells cost 1. Returns the water cells of the cheapest route.
function waterOnRoute(terrain, a, b) {
  const { cols, rows, types } = terrain;
  const mb = CombatConfig.mapBounds;
  const cs = terrain.cellSize;
  const col = x => Math.max(0, Math.min(cols - 1, Math.floor((x - terrain.bounds.minX) / cs)));
  const row = z => Math.max(0, Math.min(rows - 1, Math.floor((z - terrain.bounds.minZ) / cs)));
  const ix0 = col(mb.minX), ix1 = col(mb.maxX), iz0 = row(mb.minZ), iz1 = row(mb.maxZ);
  const start = row(a.z) * cols + col(a.x);
  const goal = row(b.z) * cols + col(b.x);

  const cost = new Int32Array(cols * rows).fill(0x7fffffff);
  const parent = new Int32Array(cols * rows).fill(-1);
  cost[start] = 0;
  let current = [start], next = [], level = 0;
  while (current.length) {
    for (let h = 0; h < current.length; h++) {
      const c = current[h];
      if (cost[c] !== level) continue;
      if (c === goal) {
        const water = [];
        for (let k = goal; k >= 0; k = parent[k]) {
          if (isWaterType(types[k])) water.push(k);
        }
        return water;
      }
      const cx = c % cols, cz = (c / cols) | 0;
      for (let d = 0; d < 4; d++) {
        const nx = cx + (d === 0 ? 1 : d === 1 ? -1 : 0);
        const nz = cz + (d === 2 ? 1 : d === 3 ? -1 : 0);
        if (nx < ix0 || nx > ix1 || nz < iz0 || nz > iz1) continue;
        const n = nz * cols + nx;
        if (types[n] === TerrainType.VOLCANO) continue;
        const step = isWaterType(types[n]) ? 1 : 0;
        if (level + step >= cost[n]) continue;
        cost[n] = level + step;
        parent[n] = c;
        (step ? next : current).push(n);
      }
    }
    current = next;
    next = [];
    level++;
  }
  return [];
}

export const TerrainCrossingPass = {
  place(terrain, { region }) {
    const hasWater = terrain.types.some(isWaterType);
    if (!hasWater) return;

    const bridges = riverBridges(terrain);
    const wet = snapshotWater(terrain);
    for (const b of bridges) {
      const spec = BridgeTiers[b.tier];
      paintDeck(terrain, wet, b.x1, b.z1, b.x2, b.z2, spec.halfWidth, spec.type);
    }

    const f = terrain.armyFocus || { a: { x: 0, z: -55 }, b: { x: 0, z: 55 } };
    // Water right at an army's own spot is no crossing (deployment moves off it): no causeway there.
    const nearFocus = idx => {
      const x = terrain.cellCenterX(idx % terrain.cols), z = terrain.cellCenterZ((idx / terrain.cols) | 0);
      return Math.hypot(x - f.a.x, z - f.a.z) < 14 || Math.hypot(x - f.b.x, z - f.b.z) < 14;
    };
    const cs = terrain.cellSize;
    const cell = idx => ({ x: terrain.cellCenterX(idx % terrain.cols), z: terrain.cellCenterZ((idx / terrain.cols) | 0) });
    // Unbroken runs of route water. A run under MIN_CAUSEWAY_CELLS is a stub that
    // joins nothing, so it gets no causeway.
    const runs = [];
    let run = [];
    for (const idx of waterOnRoute(terrain, f.a, f.b).filter(i => !nearFocus(i))) {
      const p = cell(idx), last = run.length ? cell(run[run.length - 1]) : null;
      if (last && Math.hypot(p.x - last.x, p.z - last.z) > cs * 1.5) { runs.push(run); run = []; }
      run.push(idx);
    }
    if (run.length) runs.push(run);
    const kept = runs.filter(r => r.length >= MIN_CAUSEWAY_CELLS);
    const water = kept.flat();
    for (const idx of water) {
      const c = cell(idx);
      terrain.fillCircle(c.x, c.z, CAUSEWAY_HALF_WIDTH, TerrainType.BRIDGE_WOOD);
    }

    markBridgeWater(terrain, wet);
    for (const b of bridges) {
      addBridgeSpan(terrain, [{ x: b.x1, z: b.z1 }, { x: b.x2, z: b.z2 }], BridgeTiers[b.tier].halfWidth, b.tier);
    }
    for (const r of kept) addBridgeSpan(terrain, r.map(cell), CAUSEWAY_HALF_WIDTH, 1);

    if (bridges.length || water.length) {
      const level = terrain.waterLevel || 0;
      if (terrain.height.nonFlat !== false) {
        raiseBridgeCells(terrain, region, Math.max(level + 0.65, 0.35), level);
      }
      // Anything solid on a new deck would block it.
      terrain.removeObstaclesWhere(o => o.kind !== ObstacleKind.WALL &&
        isDeckType(terrain.typeAt(o.x, o.z)));
      for (const b of bridges) addBridgeParapets(terrain, b, 0);
    }

    terrain.removeObstaclesWhere(o => o.kind !== ObstacleKind.WALL &&
      isWaterType(terrain.typeAt(o.x, o.z)));
  }
};
