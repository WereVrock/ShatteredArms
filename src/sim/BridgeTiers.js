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
