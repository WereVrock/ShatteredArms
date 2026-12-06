// Hounds cut off from their handlers by a finger of water (a lava bank behaves
// the same) must walk round its end instead of pushing at the bank.
import { unit, FACE_EAST, FACE_NORTH } from './helpers.js';
import { TerrainMap } from '../../sim/TerrainMap.js';
import { TerrainType } from '../../config/TerrainConfig.js';

let cutOff = [];

export default {
  id: 'hounds-across-water',
  name: 'Hounds round a water finger',
  description: 'Half of a pack starts across a water finger from its handlers. All of it must get back.',
  maxTicks: 600,
  aiTeams: [],
  build() {
    cutOff = [];
    return [
      unit('blue-hounds', 'blue', 'goblinHoundHandler', 8, -6, FACE_EAST, { rows: 2, cols: 4 }),
      unit('red-far', 'red', 'spearman', 60, 60, FACE_NORTH)
    ];
  },
  onTick(ctx) {
    const u = ctx.sim.unitsById.get('blue-hounds');
    if (ctx.tick === 0) {
      const t = new TerrainMap();
      for (let z = -30; z <= 6; z += 0.5) t.fillCircle(0, z, 2.5, TerrainType.DEEP_WATER);
      t.touch();
      ctx.sim.setTerrain(t);
      cutOff = u.companions.filter((h, i) => i % 2 === 0);
      cutOff.forEach((h, i) => {
        h.pos.x = h.terrainSafeX = -8;
        h.pos.z = h.terrainSafeZ = -10 + i;
      });
    }
    if (ctx.tick > 0 && ctx.tick % 100 === 0) {
      ctx.log(`t${ctx.tick} still west: ${cutOff.filter(h => h.pos.x < 2).length}/${cutOff.length}`);
    }
  },
  onEnd(ctx) {
    const left = cutOff.filter(h => h.pos.x < 2).length;
    ctx.log(left === 0 ? 'OK: every hound got round' : `FAILED: ${left} hounds stuck across the water`);
  }
};
