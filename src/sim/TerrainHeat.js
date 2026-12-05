import { TerrainConfig } from '../config/TerrainConfig.js';
import { BiomeList } from '../config/BiomeConfig.js';

// Marks the cells where desert heat tires soldiers (terrain.heatMask, read
// through TerrainMap.isHot). The surroundings of a pond are cool.
export const TerrainHeat = {
  build(terrain, biomeGrid) {
    const cfg = TerrainConfig.heat;
    const hotBiome = BiomeList.map(b => cfg.biomes.includes(b.id));
    const mask = new Uint8Array(terrain.cols * terrain.rows);
    let any = false;
    for (let i = 0; i < mask.length; i++) {
      if (hotBiome[biomeGrid[i]]) { mask[i] = 1; any = true; }
    }
    if (!any) { terrain.heatMask = null; return; }

    const cs = terrain.cellSize;
    const b = terrain.bounds;
    for (const p of terrain._pondPositions || []) {
      const r = p.radius * cfg.oasisRadiusMult;
      const ix0 = Math.max(0, Math.floor((p.x - r - b.minX) / cs));
      const ix1 = Math.min(terrain.cols - 1, Math.floor((p.x + r - b.minX) / cs));
      const iz0 = Math.max(0, Math.floor((p.z - r - b.minZ) / cs));
      const iz1 = Math.min(terrain.rows - 1, Math.floor((p.z + r - b.minZ) / cs));
      for (let iz = iz0; iz <= iz1; iz++) {
        for (let ix = ix0; ix <= ix1; ix++) {
          const dx = terrain.cellCenterX(ix) - p.x;
          const dz = terrain.cellCenterZ(iz) - p.z;
          if (dx * dx + dz * dz <= r * r) mask[iz * terrain.cols + ix] = 0;
        }
      }
    }
    terrain.heatMask = mask;
  }
};
