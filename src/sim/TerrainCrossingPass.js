import { TerrainType, ObstacleKind } from '../config/TerrainConfig.js';
import { CombatConfig } from '../config/CombatConfig.js';
import { raiseBridgeCells, addBridgeParapets } from './TerrainGenerator.js';

// Water is impassable, so after all water is painted:
//   1. every river gets two bridges near the battle,
//   2. if the two armies still cannot reach each other on foot, a causeway
//      is laid across the narrowest water on the way,
//   3. plants and rocks left standing in water are removed.

const BRIDGE_HALF_WIDTH = 4.5;
const BRIDGE_OFFSETS = [-52, 62];

function isWaterType(t) {
  return t === TerrainType.SHALLOW_WATER || t === TerrainType.DEEP_WATER;
}

function paintDeck(terrain, x1, z1, x2, z2, halfWidth) {
  const len = Math.hypot(x2 - x1, z2 - z1);
  const n = Math.max(1, Math.ceil(len));
  for (let i = 0; i <= n; i++) {
    const f = i / n;
    const x = x1 + (x2 - x1) * f, z = z1 + (z2 - z1) * f;
    terrain.fillCircle(x, z, halfWidth, TerrainType.ROAD_STONE);
  }
}

function riverBridges(terrain) {
  const bridges = [];
  const focus = terrain.armyFocus;
  const mid = focus
    ? { x: (focus.a.x + focus.b.x) / 2, z: (focus.a.z + focus.b.z) / 2 }
    : { x: 0, z: 0 };
  const paths = terrain._riverPaths || [];
  // The last path of a tributary layout joins the main river; it is short
  // enough to walk round, but gets its crossings too where it passes by.
  for (const path of paths) {
    if (path.length < 10) continue;
    const alongX = Math.abs(path[path.length - 1].x - path[0].x) >=
                   Math.abs(path[path.length - 1].z - path[0].z);
    for (const off of BRIDGE_OFFSETS) {
      const want = (alongX ? mid.x : mid.z) + off;
      let idx = -1, best = 3;
      for (let i = 0; i < path.length; i++) {
        const d = Math.abs((alongX ? path[i].x : path[i].z) - want);
        if (d < best) { best = d; idx = i; }
      }
      if (idx < 0) continue;
      const p = path[idx];
      const a = path[Math.max(0, idx - 3)], b = path[Math.min(path.length - 1, idx + 3)];
      const len = Math.hypot(b.x - a.x, b.z - a.z) || 1;
      const nx = -(b.z - a.z) / len, nz = (b.x - a.x) / len;
      const reach = p.bankWidth + 3.5;
      bridges.push({
        x1: p.x - nx * reach, z1: p.z - nz * reach,
        x2: p.x + nx * reach, z2: p.z + nz * reach
      });
    }
  }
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
    for (const b of bridges) paintDeck(terrain, b.x1, b.z1, b.x2, b.z2, BRIDGE_HALF_WIDTH);

    const f = terrain.armyFocus || { a: { x: 0, z: -55 }, b: { x: 0, z: 55 } };
    const water = waterOnRoute(terrain, f.a, f.b);
    for (const idx of water) {
      terrain.fillCircle(
        terrain.cellCenterX(idx % terrain.cols), terrain.cellCenterZ((idx / terrain.cols) | 0),
        BRIDGE_HALF_WIDTH, TerrainType.ROAD_STONE);
    }

    if (bridges.length || water.length) {
      const level = terrain.waterLevel || 0;
      if (terrain.height.nonFlat !== false) {
        raiseBridgeCells(terrain, region, Math.max(level + 0.65, 0.35), level);
      }
      // Anything solid on a new deck would block it.
      terrain.removeObstaclesWhere(o => o.kind !== ObstacleKind.WALL &&
        terrain.typeAt(o.x, o.z) === TerrainType.ROAD_STONE);
      for (const b of bridges) addBridgeParapets(terrain, b, BRIDGE_HALF_WIDTH);
    }

    terrain.removeObstaclesWhere(o => o.kind !== ObstacleKind.WALL &&
      isWaterType(terrain.typeAt(o.x, o.z)));
  }
};
