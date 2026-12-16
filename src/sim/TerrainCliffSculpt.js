import { TerrainConfig, TerrainType } from '../config/TerrainConfig.js';

// Turns a rock-ridge contour line into a real cliff: the ground on the uphill
// side is lifted into a sharp step (raise only, so no lake can end up above its
// shore), and the cells on the face are painted rocky. The ridge's rocks keep
// the collision; the view hides all but the end boulders (TerrainObstacleView).

const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

// Cell types the cliff must not touch (roads, water, bridges, the volcano).
function untouchable(types, cols, rows, ix, iz, set) {
  if (ix < 0 || iz < 0 || ix >= cols || iz >= rows) return true;
  return set.has(types[iz * cols + ix]);
}

// points: [{x, z}] along the contour, spacing `step`. up: [{x, z}] unit uphill.
export function sculptCliff(terrain, points, up, noSet) {
  const cfg = TerrainConfig.ridge.cliff;
  const H = terrain.height;
  const cs = terrain.cellSize;
  const b = H.bounds;
  const n = points.length;
  const reach = cfg.plateau + cfg.fade + cfg.halfWidth + 2;

  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const p of points) {
    minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
    minZ = Math.min(minZ, p.z); maxZ = Math.max(maxZ, p.z);
  }
  const ix0 = Math.max(0, Math.floor((minX - reach - b.minX) / cs));
  const ix1 = Math.min(H.vertCols - 1, Math.ceil((maxX + reach - b.minX) / cs));
  const iz0 = Math.max(0, Math.floor((minZ - reach - b.minZ) / cs));
  const iz1 = Math.min(H.vertRows - 1, Math.ceil((maxZ + reach - b.minZ) / cs));

  // Fade the step out over the first / last few points.
  const taper = (i) => smooth(0, cfg.taperPoints, Math.min(i, n - 1 - i) + 0.5);
  const slab = (points.length > 1
    ? Math.hypot(points[1].x - points[0].x, points[1].z - points[0].z) : 2) * 1.1;

  const raise = [];
  for (let iz = iz0; iz <= iz1; iz++) {
    for (let ix = ix0; ix <= ix1; ix++) {
      const vx = b.minX + ix * cs, vz = b.minZ + iz * cs;
      let best = 0;
      for (let i = 0; i < n; i++) {
        const dx = vx - points[i].x, dz = vz - points[i].z;
        if (dx * dx + dz * dz > reach * reach) continue;
        const d = dx * up[i].x + dz * up[i].z;                  // + = uphill
        const l = Math.abs(dx * -up[i].z + dz * up[i].x);       // along the line
        const lat = 1 - smooth(slab, slab * 2, l);
        if (lat <= 0) continue;
        const prof = smooth(-cfg.halfWidth, cfg.halfWidth, d) *
          (1 - smooth(cfg.plateau, cfg.plateau + cfg.fade, d));
        const v = cfg.rise * prof * lat * taper(i);
        if (v > best) best = v;
      }
      if (best <= 0.001) continue;
      // Keep clear of roads and water: fade the lift out over 3 cells.
      let nearest = 4;
      for (let dz = -3; dz <= 3 && nearest > 0; dz++) {
        for (let dx = -3; dx <= 3; dx++) {
          if (untouchable(terrain.types, terrain.cols, terrain.rows, ix + dx, iz + dz, noSet)) {
            nearest = Math.min(nearest, Math.max(Math.abs(dx), Math.abs(dz)));
          }
        }
      }
      const f = smooth(0, 3, nearest - 0.5 > 3 ? 3 : nearest - 0.5);
      if (f <= 0) continue;
      raise.push([ix, iz, best * f]);
    }
  }
  for (const [ix, iz, r] of raise) H.setVertex(ix, iz, H.getVertex(ix, iz) + r);

  // Paint the face and its foot as rocky ground.
  for (let i = 0; i < n; i++) {
    for (let a = -cfg.paintBelow; a <= cfg.paintAbove; a += cs * 0.5) {
      const x = points[i].x + up[i].x * a, z = points[i].z + up[i].z * a;
      const c = terrain.cellIndexAt(x, z);
      if (c < 0 || noSet.has(terrain.types[c])) continue;
      terrain.types[c] = TerrainType.ROCKY;
    }
  }
}
