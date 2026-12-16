import { hash2 } from './TerrainNoise.js';
import { Biomes } from '../config/BiomeConfig.js';

// Biomes eligible as the "home biome" of a map. The special override
// biomes (ruins, oasis) are excluded: they are applied as pockets on top
// of the climate mosaic, not as whole-map settings.
const HOME_BIOME_IDS = [
  'grassland', 'woodland', 'marsh', 'highland', 'arid',
  'river', 'steppes', 'jungle', 'wasteland', 'seaside'
];

// The seed-picked biome of a battle that did not name one. The old hybrid
// 'auto' mosaic is gone: 'auto' now means this single biome.
export function singleBiomeIdFor(seed) {
  return HOME_BIOME_IDS[Math.floor(hash2(seed, 7, 211) * HOME_BIOME_IDS.length)];
}

// Decides which biome the battlefield belongs to. Deterministic for a given
// seed + biome id, so multiplayer peers agree. Any id in Biomes gives that
// biome everywhere; 'auto' / unknown ids give the seed-picked one.
export class BiomeField {
  constructor(seed, biomeId = 'auto') {
    this.seed = seed;
    this.forced = (biomeId && biomeId !== 'auto' && Biomes[biomeId])
      ? Biomes[biomeId] : Biomes[singleBiomeIdFor(seed)];
    // Kept for TerrainGenerator's 'auto' checks (river / seaside / volcanic).
    this.homeBiome = this.forced;
  }

  biomeAt() { return this.forced; }

  reliefMultAt() { return this.forced.relief; }

  // Mountain massif settings of the biome (see TerrainMountains), or null.
  mountains() { return this.forced.mountains || null; }
}
