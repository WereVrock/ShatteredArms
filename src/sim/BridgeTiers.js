import { TerrainType } from '../config/TerrainConfig.js';

// Three kinds of bridge. A river may have the main road's bridge plus ONE
// extra bridge, and the extra one is always a tier lower.
//   1 wooden      dirt road, or no road at all
//   2 stone       dirt or stone main road (the classic cobbled deck)
//   3 wide stone  stone main road only
export const BridgeTiers = {
  1: { tier: 1, name: 'wooden', type: TerrainType.BRIDGE_WOOD, halfWidth: 2.4, rail: { height: 0.45, thickness: 0.22, wood: true } },
  2: { tier: 2, name: 'stone', type: TerrainType.ROAD_STONE, halfWidth: 3.6, rail: { height: 0.85 } },
  3: { tier: 3, name: 'wide stone', type: TerrainType.ROAD_STONE, halfWidth: 5.2, rail: { height: 1.05 } }
};

// Tier of the main road's bridge: roll once per bridge.
export function roadBridgeTier(rng, stoneRoad) {
  if (stoneRoad) return rng() < 0.6 ? 3 : 2;
  return rng() < 0.5 ? 2 : 1;
}

export function isDeckType(t) {
  return t === TerrainType.ROAD_STONE || t === TerrainType.BRIDGE_WOOD;
}

// ---- Visual bridge data (render only; the sim keeps the raised deck cells) ----
// The deck is drawn as a slab on piers over the river instead of a raised bank:
//   terrain.bridgeWet      per cell: 1 where the deck replaced water
//   terrain.bridgeBed      vertex key -> height before the deck raised it
//   terrain.bridgeSpans    [{ pts, halfWidth, tier }] centrelines for the slab model
export function markBridgeWater(terrain, wet) {
  if (!terrain.bridgeWet) terrain.bridgeWet = new Uint8Array(terrain.types.length);
  for (let i = 0; i < wet.length; i++) {
    if (wet[i] && isDeckType(terrain.types[i])) terrain.bridgeWet[i] = 1;
  }
}

export function addBridgeSpan(terrain, pts, halfWidth, tier) {
  if (!terrain.bridgeSpans) terrain.bridgeSpans = [];
  terrain.bridgeSpans.push({ pts: pts.map(p => ({ x: p.x, z: p.z })), halfWidth, tier });
}

export function rememberBridgeBed(terrain, vx, vz, h) {
  if (!terrain.bridgeBed) terrain.bridgeBed = new Map();
  const key = vz * (terrain.cols + 1) + vx;
  if (!terrain.bridgeBed.has(key)) terrain.bridgeBed.set(key, h);
}

// Height this vertex had before a bridge deck raised it, if it borders deck
// that sits over water; otherwise null.
export function bridgeBedHeight(terrain, vx, vz) {
  const bed = terrain.bridgeBed, wet = terrain.bridgeWet;
  if (!bed || !wet) return null;
  const h = bed.get(vz * (terrain.cols + 1) + vx);
  if (h === undefined) return null;
  // Only where every neighbouring cell is water or deck-over-water: a vertex that
  // also touches bank keeps the raised ground, so the slab lands on solid earth.
  const { cols, rows, types } = terrain;
  let any = false;
  for (let dz = -1; dz <= 0; dz++) {
    for (let dx = -1; dx <= 0; dx++) {
      const x = vx + dx, z = vz + dz;
      if (x < 0 || z < 0 || x >= cols || z >= rows) continue;
      const i = z * cols + x;
      if (wet[i]) { any = true; continue; }
      const t = types[i];
      if (t !== TerrainType.SHALLOW_WATER && t !== TerrainType.DEEP_WATER) return null;
    }
  }
  return any ? h : null;
}

// Deck paint stays a bit narrower than the painted circle and is kept off the
// land: cells further than DECK_SHORE_CELLS from water keep their own ground,
// else the deck colour shows as loose tiles beside the rails and past the ends.
const DECK_SHORE_CELLS = 2;
const DECK_INSET = 0.4;

// Which cells are water NOW (take before any deck is painted: paint overwrites it).
export function snapshotWater(terrain) {
  const w = new Uint8Array(terrain.types.length);
  for (let i = 0; i < w.length; i++) {
    const t = terrain.types[i];
    if (t === TerrainType.SHALLOW_WATER || t === TerrainType.DEEP_WATER) w[i] = 1;
  }
  return w;
}

// Paints one deck circle of a bridge span, only on water and its shore.
export function paintDeckCircle(terrain, wet, x, z, halfWidth, type) {
  const cs = terrain.cellSize, r = Math.max(cs * 0.5, halfWidth - DECK_INSET);
  const { cols, rows } = terrain;
  const ix0 = Math.max(0, Math.floor((x - r - terrain.bounds.minX) / cs));
  const ix1 = Math.min(cols - 1, Math.floor((x + r - terrain.bounds.minX) / cs));
  const iz0 = Math.max(0, Math.floor((z - r - terrain.bounds.minZ) / cs));
  const iz1 = Math.min(rows - 1, Math.floor((z + r - terrain.bounds.minZ) / cs));
  for (let iz = iz0; iz <= iz1; iz++) {
    for (let ix = ix0; ix <= ix1; ix++) {
      const dx = terrain.cellCenterX(ix) - x, dz = terrain.cellCenterZ(iz) - z;
      if (dx * dx + dz * dz > r * r) continue;
      let near = false;
      for (let oz = -DECK_SHORE_CELLS; oz <= DECK_SHORE_CELLS && !near; oz++) {
        const cz = iz + oz;
        if (cz < 0 || cz >= rows) continue;
        for (let ox = -DECK_SHORE_CELLS; ox <= DECK_SHORE_CELLS; ox++) {
          const cx = ix + ox;
          if (cx >= 0 && cx < cols && wet[cz * cols + cx]) { near = true; break; }
        }
      }
      if (near) terrain.types[iz * cols + ix] = type;
    }
  }
}
