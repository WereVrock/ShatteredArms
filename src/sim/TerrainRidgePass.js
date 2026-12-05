import { TerrainConfig, TerrainType } from '../config/TerrainConfig.js';

// Rock ridges along the steepest slopes of the battlefield. A ridge is a
// chain of overlapping big rocks following the contour line, so it cannot be
// crossed; ridges are kept short so there is always a way round. Runs after
// the heights, water and road are final.

const NO_RIDGE = new Set([
  TerrainType.ROAD, TerrainType.ROAD_STONE,
  TerrainType.SHALLOW_WATER, TerrainType.DEEP_WATER, TerrainType.VOLCANO
]);

function gradient(terrain, x, z) {
  return {
    x: terrain.height.slopeAlong(x, z, 1, 0),
    z: terrain.height.slopeAlong(x, z, 0, 1)
  };
}

function nearArmy(terrain, x, z, clearance) {
  const f = terrain.armyFocus;
  if (!f) return Math.hypot(x, z) < clearance;
  return Math.hypot(x - f.a.x, z - f.a.z) < clearance ||
         Math.hypot(x - f.b.x, z - f.b.z) < clearance;
}

function usable(terrain, x, z, cfg) {
  if (Math.abs(x) > cfg.fieldExtent || Math.abs(z) > cfg.fieldExtent) return false;
  if (nearArmy(terrain, x, z, cfg.armyClearance)) return false;
  // A 3 unit probe keeps the rocks off roads and out of water.
  for (let dz = -3; dz <= 3; dz += 3) {
    for (let dx = -3; dx <= 3; dx += 3) {
      if (NO_RIDGE.has(terrain.typeAt(x + dx, z + dz))) return false;
    }
  }
  return true;
}

// Walks the contour from (x, z) in direction `sign` while it stays steep.
function trace(terrain, x, z, sign, minSlope, maxLen, cfg) {
  const points = [];
  for (let len = cfg.step; len <= maxLen; len += cfg.step) {
    const g = gradient(terrain, x, z);
    const s = Math.hypot(g.x, g.z);
    if (s < minSlope) break;
    x += (-g.z / s) * cfg.step * sign;
    z += (g.x / s) * cfg.step * sign;
    if (!usable(terrain, x, z, cfg)) break;
    points.push({ x, z });
  }
  return points;
}

export const TerrainRidgePass = {
  place(terrain, { rng }) {
    const cfg = TerrainConfig.ridge;
    terrain.height.refreshFlatFlag();
    if (!terrain.height.nonFlat) return;

    const slopes = [];
    const cells = [];
    for (let z = -cfg.fieldExtent; z <= cfg.fieldExtent; z += 4) {
      for (let x = -cfg.fieldExtent; x <= cfg.fieldExtent; x += 4) {
        const g = gradient(terrain, x, z);
        const s = Math.hypot(g.x, g.z);
        slopes.push(s);
        cells.push({ x, z, s });
      }
    }
    slopes.sort((a, b) => a - b);
    const threshold = Math.max(cfg.minSlope,
      slopes[Math.floor((slopes.length - 1) * cfg.slopePercentile)]);

    const seeds = cells.filter(c => c.s >= threshold);
    // Ridges nearest the battle first: those are the ones that matter.
    seeds.sort((a, b) => (Math.hypot(a.x, a.z) - a.s * 300) - (Math.hypot(b.x, b.z) - b.s * 300));

    const taken = [];
    for (const seed of seeds) {
      if (taken.length >= cfg.maxRidges) break;
      if (!usable(terrain, seed.x, seed.z, cfg)) continue;
      if (taken.some(t => Math.hypot(t.x - seed.x, t.z - seed.z) < cfg.spacing)) continue;
      const half = cfg.maxLength * 0.5;
      const low = threshold * 0.7;
      const line = trace(terrain, seed.x, seed.z, -1, low, half, cfg).reverse()
        .concat([seed], trace(terrain, seed.x, seed.z, 1, low, half, cfg));
      if ((line.length - 1) * cfg.step < cfg.minLength) continue;
      taken.push(seed);
      for (let i = 0; i < line.length; i++) {
        const end = i === 0 || i === line.length - 1;
        const r = (end ? 1.2 : 1.55) + rng() * 0.45;
        const rock = terrain.addRock(line[i].x, line[i].z, r, rng() * Math.PI * 2);
        rock.ridge = true;
      }
    }
    terrain.ridgeCount = taken.length;
  }
};
