import { TerrainType } from '../config/TerrainConfig.js';

// A small harbor where a road reaches the sea: a stone jetty standing in the
// water, mooring posts, two beached or moored boats and some cargo. Runs only
// when the road pass recorded terrain.roadEnd.

const JETTY_LENGTH = 22;
const JETTY_HALF_WIDTH = 3.2;

function addBoat(terrain, x, z, angle, length) {
  const ca = Math.cos(angle), sa = Math.sin(angle);
  const at = (lx, lz) => ({ x: x + lx * ca - lz * sa, z: z + lx * sa + lz * ca });
  const hull = [at(-length, 0), at(0, -1.4), at(length, 0), at(0, 1.4)];
  for (let i = 0; i < 4; i++) {
    const a = hull[i], b = hull[(i + 1) % 4];
    // Boats ride on the water, not on the sea bed below it.
    terrain.addFallenLog(a.x, a.z, b.x, b.z).floatY = terrain.waterLevel || 0;
  }
}

export const TerrainHarborPass = {
  place(terrain, { rng }) {
    const end = terrain.roadEnd;
    const sea = terrain.sea;
    if (!end || !sea || sea.side > 1) return;

    // Out to sea: -Z for the side-0 sea, +Z for side 1.
    const dir = sea.side === 0 ? -1 : 1;
    const level = terrain.waterLevel || 0;
    const deck = level + 0.65;
    const H = terrain.height;
    const cs = terrain.cellSize;
    const b = terrain.bounds;

    for (let d = -4; d <= JETTY_LENGTH; d += 1) {
      terrain.fillCircle(end.x, end.z + dir * d, JETTY_HALF_WIDTH, TerrainType.ROAD_STONE);
    }
    const ix0 = Math.floor((end.x - JETTY_HALF_WIDTH - b.minX) / cs);
    const ix1 = Math.ceil((end.x + JETTY_HALF_WIDTH - b.minX) / cs);
    const za = end.z - dir * 4, zb = end.z + dir * JETTY_LENGTH;
    const iz0 = Math.floor((Math.min(za, zb) - b.minZ) / cs);
    const iz1 = Math.ceil((Math.max(za, zb) - b.minZ) / cs);
    for (let iz = iz0; iz <= iz1; iz++) {
      for (let ix = ix0; ix <= ix1; ix++) {
        if (H.getVertex(ix, iz) < deck) H.setVertex(ix, iz, deck);
      }
    }

    for (let d = 2; d <= JETTY_LENGTH; d += 5) {
      for (const side of [-1, 1]) {
        terrain.addColumn(end.x + side * (JETTY_HALF_WIDTH + 0.4), end.z + dir * d, 1.5);
      }
    }
    addBoat(terrain, end.x + 8, end.z + dir * (11 + rng() * 5), Math.PI / 2 + (rng() - 0.5) * 0.4, 4);
    addBoat(terrain, end.x - 8, end.z + dir * (14 + rng() * 5), Math.PI / 2 + (rng() - 0.5) * 0.4, 3.2);
    // Cargo stacked beside the landward end.
    for (let i = 0; i < 5; i++) {
      const x = end.x + 6 + rng() * 4;
      const z = end.z - dir * (4 + rng() * 7);
      terrain.addFallenLog(x, z, x + 1.4, z + (rng() - 0.5));
    }
  }
};
